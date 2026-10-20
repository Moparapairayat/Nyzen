<?php

namespace App\Services;

use App\Models\JournalEntry;
use App\Models\LedgerAccount;
use App\Models\Transaction;
use App\Models\User;
use App\Models\Wallet;
use App\Services\Ledger\InsufficientFundsException;
use App\Services\Ledger\LedgerService;
use App\Services\Ledger\Leg;
use App\Support\Money\IsoCurrencies;
use App\Support\Money\Money;
use App\Support\NotificationEmail;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use RuntimeException;

class WalletFlowService
{
    public function __construct(
        private readonly WalletCurrencyService $currencies,
        private readonly UserNotificationService $notifications,
        private readonly TransactionDomainSyncService $domainSync,
        private readonly LedgerService $ledger,
    ) {}

    /**
     * The user's wallet in one currency. A user holds a separate balance per
     * currency; the wallet is created, empty, the first time it is needed.
     */
    public function walletFor(User $user, ?string $currency = null): Wallet
    {
        $code = $this->currencies->activeWalletCurrency($user, $currency);
        $wallet = $this->currencyWallet($user, $code);
        $wallet->setAttribute('requested_currency', $code);
        $wallet->syncOriginalAttribute('requested_currency');

        return $wallet;
    }

    public function resolveCurrency(User $user, ?string $currency = null): string
    {
        return $this->currencies->activeWalletCurrency($user, $currency);
    }

    /**
     * @return array{
     *   wallet:array<string, mixed>,
     *   active_currency:string,
     *   total_balance:float,
     *   wallets:list<array<string, mixed>>,
     *   supported_currencies:list<array<string, mixed>>,
     *   fx:array<string, mixed>
     * }
     */
    public function summarizeWallets(User $user, ?string $displayCurrency = null): array
    {
        $activeCurrency = $this->currencies->activeWalletCurrency($user, $displayCurrency);
        $active = $this->currencyWallet($user, $activeCurrency);
        $activeBalance = round((float) $active->balance, 2);

        // Each currency is its own balance. The total is those balances valued
        // in the active currency, for display only.
        $walletPayload = [];
        $total = 0.0;
        foreach ($this->currencies->supportedWalletCodes() as $code) {
            $wallet = $code === $activeCurrency ? $active : $this->existingWallet($user, $code);
            $balance = $wallet instanceof Wallet ? round((float) $wallet->balance, 2) : 0.0;
            $valueInActive = $this->convertAmount($balance, $code, $activeCurrency);
            $total += $valueInActive;

            $walletPayload[] = [
                'id' => $wallet?->id,
                'currency' => $code,
                'available_balance' => $balance,
                'current_balance' => $balance,
                'ledger_balance' => $balance,
                'balance' => $balance,
                'display_balance' => $valueInActive,
                'rate_to_active' => $this->currencies->rate($code, $activeCurrency),
                'status' => $wallet instanceof Wallet ? (string) $wallet->status : 'not_opened',
                'is_active' => $code === $activeCurrency,
                'is_enabled' => true,
                'is_opened' => $wallet instanceof Wallet,
                'source_currency' => $code,
            ];
        }

        return [
            'wallet' => [
                'id' => $active->id,
                'available_balance' => $activeBalance,
                'current_balance' => $activeBalance,
                'ledger_balance' => $activeBalance,
                'balance' => $activeBalance,
                'currency' => $activeCurrency,
                'status' => (string) $active->status,
                'source_currency' => $activeCurrency,
                'source_balance' => $activeBalance,
            ],
            'active_currency' => $activeCurrency,
            'total_balance' => round($total, 2),
            'wallets' => $walletPayload,
            'supported_currencies' => $this->currencies->walletCurrencyOptions($activeCurrency),
            'fx' => $this->currencies->fxStatus(),
        ];
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function supportedCurrencies(string $displayCurrency = 'USD'): array
    {
        return $this->currencies->walletCurrencyOptions($displayCurrency);
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function supportedBankAccountCurrencies(): array
    {
        return $this->currencies->bankAccountOptions();
    }

    /**
     * @return array<string, mixed>
     */
    public function bankAccountTemplate(string $currency): array
    {
        return $this->currencies->bankAccountTemplate($currency);
    }

    public function convertAmount(float $amount, string $fromCurrency, string $toCurrency): float
    {
        return $this->currencies->convert($amount, $fromCurrency, $toCurrency);
    }

    /**
     * @param  array<string, mixed>  $meta
     */
    public function record(
        User $user,
        Wallet $wallet,
        string $type,
        string $direction,
        float $amount,
        float $fee,
        float $walletDelta,
        ?string $description = null,
        array $meta = [],
        string $status = 'success',
        ?string $idempotencyKey = null,
    ): Transaction {
        // The same payment reported twice (a callback, a webhook and the app confirming at once)
        // credits once: a key already posted returns the transaction it produced.
        if ($idempotencyKey !== null) {
            $existing = $this->transactionForKey($idempotencyKey);
            if ($existing instanceof Transaction) {
                return $existing;
            }
        }

        if ($direction === 'debit' && $walletDelta >= 0) {
            throw ValidationException::withMessages([
                'amount' => ['Invalid debit transaction configuration.'],
            ]);
        }

        if ($direction === 'credit' && $walletDelta <= 0) {
            throw ValidationException::withMessages([
                'amount' => ['Invalid credit transaction configuration.'],
            ]);
        }

        $currency = $this->transactionCurrencyForWallet($wallet);
        $moved = $this->moneyFromLegacyFloat(abs($walletDelta), $currency);

        return DB::transaction(function () use (
            $user,
            $type,
            $direction,
            $amount,
            $fee,
            $currency,
            $moved,
            $description,
            $meta,
            $status,
            $idempotencyKey
        ): Transaction {
            $ledgerWallet = $this->openedLedgerWallet($user, $currency);
            $counter = $this->ledger->system(self::counterPurposeFor($type), $currency);

            try {
                $entry = $this->ledger->post(
                    'wallet_'.$type,
                    $direction === 'debit'
                        ? $this->debitLegs($ledgerWallet, $counter, $moved, $this->moneyFromLegacyFloat(max($fee, 0), $currency))
                        : $this->creditLegs($ledgerWallet, $counter, $moved, $this->moneyFromLegacyFloat(max($fee, 0), $currency)),
                    $user,
                    $idempotencyKey,
                    $description,
                    ['type' => $type],
                );
            } catch (InsufficientFundsException) {
                throw ValidationException::withMessages([
                    'amount' => ['Insufficient balance.'],
                ]);
            }

            $replayed = Transaction::query()->where('journal_entry_id', $entry->id)->first();
            if ($replayed instanceof Transaction) {
                return $replayed;
            }

            $currencyWallet = $this->syncWalletMirror($user, $currency);

            $transaction = Transaction::create([
                'user_id' => $user->id,
                'wallet_id' => $currencyWallet->id,
                'journal_entry_id' => $entry->id,
                'tx_ref' => $this->makeRef('TXN'),
                'type' => $type,
                'direction' => $direction,
                'amount' => round($amount, 2),
                'fee' => round($fee, 2),
                'net_amount' => (float) $moved->toDecimal(),
                'currency' => $currency,
                'status' => $status,
                'description' => $description,
                'meta' => [...$meta, 'journal_entry' => $entry->reference],
            ]);

            // Keep the operational table in the same transaction as the ledger write.
            $this->domainSync->sync($transaction);

            $this->createTransactionNotification($user, $transaction);
            $this->smartAlerts($user, $transaction, $currencyWallet);

            if ($direction === 'credit') {
                try {
                    app(BankAccountBillingService::class)->processDueAccountsForUser($user);
                } catch (\Throwable) {
                    // Do not block successful credit flows if bank billing retry fails.
                }
            }

            return $transaction;
        });
    }

    /**
     * The history row for a wallet movement a dedicated flow has already posted
     * to the ledger (e.g. a currency conversion), so it shows up alongside
     * everything else the user did.
     *
     * @param  array<string, mixed>  $meta
     */
    public function logPostedMovement(
        User $user,
        JournalEntry $entry,
        string $type,
        string $direction,
        Money $amount,
        ?string $description = null,
        array $meta = [],
    ): Transaction {
        $currencyWallet = $this->syncWalletMirror($user, $amount->currency());

        $transaction = Transaction::create([
            'user_id' => $user->id,
            'wallet_id' => $currencyWallet->id,
            'journal_entry_id' => $entry->id,
            'tx_ref' => $this->makeRef('TXN'),
            'type' => $type,
            'direction' => $direction,
            'amount' => (float) $amount->toDecimal(),
            'fee' => 0,
            'net_amount' => (float) $amount->toDecimal(),
            'currency' => $amount->currency(),
            'status' => 'success',
            'description' => $description,
            'meta' => [...$meta, 'journal_entry' => $entry->reference],
        ]);

        $this->domainSync->sync($transaction);
        $this->createTransactionNotification($user, $transaction);
        $this->smartAlerts($user, $transaction, $currencyWallet);

        return $transaction;
    }

    /** Large-payment and low-balance alerts, never allowed to break the movement itself. */
    private function smartAlerts(User $user, Transaction $transaction, ?Wallet $wallet): void
    {
        try {
            app(SmartAlertService::class)->afterMovement($user, $transaction, $wallet);
        } catch (\Throwable $exception) {
            report($exception);
        }
    }

    public function makeRef(string $prefix): string
    {
        for ($attempt = 0; $attempt < 10; $attempt++) {
            $reference = $this->normalizeRefPrefix($prefix)
                .$this->randomFromPool('23456789', 1)
                .$this->randomFromPool('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 10);

            if (! Transaction::query()->where('tx_ref', $reference)->exists()) {
                return $reference;
            }
        }

        throw new RuntimeException('Unable to generate a unique transaction reference.');
    }

    public function displayBalance(Wallet $wallet, ?string $currency = null): float
    {
        $displayCurrency = $this->currencies->normalizeWalletCurrency(
            $currency ?: (string) $wallet->getAttribute('requested_currency'),
            (string) $wallet->currency,
        );

        return $this->convertAmount(
            round((float) $wallet->balance, 2),
            (string) $wallet->currency,
            $displayCurrency,
        );
    }

    private function transactionCurrencyForWallet(Wallet $wallet): string
    {
        return $this->currencies->normalizeWalletCurrency(
            (string) ($wallet->getAttribute('requested_currency') ?? ''),
            (string) $wallet->currency,
        );
    }

    /**
     * Carry a wallet balance that predates the ledger into it, once, then
     * return the user's ledger account for that currency.
     */
    public function openedLedgerWallet(User $user, string $currency): LedgerAccount
    {
        $account = $this->ledger->userWallet($user, $currency);
        $wallet = $this->existingWallet($user, $currency);

        if ($wallet instanceof Wallet && ! $account->postings()->exists()) {
            $opening = $this->moneyFromLegacyFloat((float) $wallet->balance, $currency);
            if ($opening->isPositive()) {
                $this->ledger->post(
                    'opening_balance',
                    [
                        Leg::debit($this->ledger->system(LedgerService::PURPOSE_OPENING_BALANCE, $currency), $opening),
                        Leg::credit($account, $opening),
                    ],
                    $user,
                    "opening-balance:wallet:{$wallet->id}",
                    'Balance carried over to the ledger',
                );
                $account->refresh();
            }
        }

        return $account;
    }

    /** The wallet row for one currency, created empty if the user has none. */
    private function currencyWallet(User $user, string $currency): Wallet
    {
        $existing = $this->existingWallet($user, $currency);
        if ($existing instanceof Wallet) {
            return $existing;
        }

        try {
            return Wallet::query()->create([
                'user_id' => $user->id,
                'currency' => $currency,
                'balance' => 0,
                'status' => 'active',
            ]);
        } catch (UniqueConstraintViolationException) {
            return Wallet::query()
                ->where('user_id', $user->id)
                ->where('currency', $currency)
                ->firstOrFail();
        }
    }

    private function existingWallet(User $user, string $currency): ?Wallet
    {
        return Wallet::query()
            ->where('user_id', $user->id)
            ->where('currency', strtoupper($currency))
            ->first();
    }

    /**
     * `wallets.balance` mirrors the ledger so code that still reads it stays
     * correct. The ledger is the source of truth.
     */
    private function syncWalletMirror(User $user, string $currency): Wallet
    {
        $balance = $this->ledger->userWallet($user, $currency)->fresh()?->balance();
        $wallet = $this->currencyWallet($user, $currency);
        $wallet->forceFill([
            'balance' => $balance?->toDecimal() ?? '0',
            'status' => 'active',
        ])->save();

        return $wallet;
    }

    /**
     * Callers still pass float amounts; this is the one place they become
     * exact. Removed once every flow builds Money itself (plan 2.6/2.8).
     */
    /**
     * The account on the other side of a wallet movement, by what the movement is. Anything not
     * listed lands in clearing, which reconciliation expects to be empty.
     */
    public static function counterPurposeFor(string $type): string
    {
        return match ($type) {
            // USDT sent out leaves the float ZiiroPay holds for us, as deposits came into it.
            'add_money', 'deposit', 'usdt_send', 'usdt_send_refund' => LedgerService::PURPOSE_PROVIDER_FLOAT,
            'transfer', 'transfer_receive', 'request_money_paid', 'request_money_received',
            'payment_link_paid', 'payment_link_received',
            'make_payment', 'make_payment_received' => LedgerService::PURPOSE_P2P_TRANSIT,
            'bill_pay', 'airtime', 'airtime_refund', 'mfs', 'mfs_refund', 'education_fee', 'bank_transfer' => LedgerService::PURPOSE_PROVIDER_PAYABLE,
            'virtual_card_fund', 'virtual_card_withdraw' => LedgerService::PURPOSE_CARD_FLOAT,
            'virtual_card_issue', 'bank_account_setup_fee', 'bank_account_monthly_fee' => LedgerService::PURPOSE_FEES,
            'rewards_cashback' => LedgerService::PURPOSE_REWARDS_EXPENSE,
            default => LedgerService::PURPOSE_CLEARING,
        };
    }

    /**
     * Money arriving in a wallet: from the counter-account, except a fee being handed back
     * (a cancelled or failed payment), which returns from NyZen's fee account.
     *
     * @return list<Leg>
     */
    private function creditLegs(LedgerAccount $wallet, LedgerAccount $counter, Money $moved, Money $feeReturned): array
    {
        $feeReturned = $feeReturned->compare($moved) > 0 ? $moved : $feeReturned;
        $principal = $moved->minus($feeReturned);
        $fees = $this->ledger->system(LedgerService::PURPOSE_FEES, $moved->currency());

        return array_values(array_filter([
            $principal->isPositive() ? Leg::debit($counter, $principal) : null,
            $feeReturned->isPositive() ? Leg::debit($fees, $feeReturned) : null,
            Leg::credit($wallet, $moved),
        ]));
    }

    /**
     * Money leaving a wallet: the fee to NyZen's fee account, the rest to the counter-account.
     *
     * @return list<Leg>
     */
    private function debitLegs(LedgerAccount $wallet, LedgerAccount $counter, Money $moved, Money $fee): array
    {
        $fee = $fee->compare($moved) > 0 ? $moved : $fee;
        $principal = $moved->minus($fee);
        $fees = $this->ledger->system(LedgerService::PURPOSE_FEES, $moved->currency());

        return array_values(array_filter([
            Leg::debit($wallet, $moved),
            $principal->isPositive() ? Leg::credit($counter, $principal) : null,
            $fee->isPositive() ? Leg::credit($fees, $fee) : null,
        ]));
    }

    private function transactionForKey(string $idempotencyKey): ?Transaction
    {
        $entryId = JournalEntry::query()->where('idempotency_key', $idempotencyKey)->value('id');

        return $entryId === null ? null : Transaction::query()->where('journal_entry_id', $entryId)->first();
    }

    private function moneyFromLegacyFloat(float $amount, string $currency): Money
    {
        return Money::of(number_format($amount, IsoCurrencies::exponent($currency), '.', ''), $currency);
    }

    private function normalizeRefPrefix(string $prefix): string
    {
        $normalized = strtoupper(preg_replace('/[^A-Z0-9]/', '', $prefix) ?? '');
        $first = substr($normalized, 0, 1);

        return $first !== '' ? $first : 'N';
    }

    private function randomFromPool(string $pool, int $length): string
    {
        $maxIndex = strlen($pool) - 1;
        $value = '';

        for ($index = 0; $index < $length; $index++) {
            $value .= $pool[random_int(0, $maxIndex)];
        }

        return $value;
    }

    private function createTransactionNotification(User $user, Transaction $transaction): void
    {
        [$title, $message] = $this->transactionNotificationCopy($transaction);
        if ($title === '' || $message === '') {
            return;
        }

        $this->notifications->notify(
            $user,
            $title,
            $message,
            [
                'category' => 'transactions',
                'type' => $transaction->type,
                'direction' => $transaction->direction,
                'reference' => $transaction->tx_ref,
                'amount' => (float) $transaction->amount,
                'fee' => (float) $transaction->fee,
                'currency' => (string) $transaction->currency,
                'status' => (string) $transaction->status,
                'counterparty_name' => (string) data_get($transaction->meta, 'counterparty.name', ''),
            ],
            [
                'category' => 'transactions',
                'type' => (string) $transaction->type,
                'email_subject' => $title,
            ],
        );
    }

    /**
     * @return array{0:string,1:string}
     */
    private function transactionNotificationCopy(Transaction $transaction): array
    {
        $currency = strtoupper((string) $transaction->currency);
        $amount = NotificationEmail::money((float) $transaction->amount, $currency);
        $type = strtolower((string) $transaction->type);
        $direction = strtolower((string) $transaction->direction);
        $meta = is_array($transaction->meta) ? $transaction->meta : [];
        $who = trim((string) data_get($meta, 'counterparty.name', ''));
        $to = $who !== '' ? " to {$who}" : '';
        $from = $who !== '' ? " from {$who}" : '';

        return match ($type) {
            'transfer' => ['Money sent', "You sent {$amount}{$to}."],
            'transfer_receive' => ['Money received', "You got {$amount}{$from}. It’s in your balance."],
            'make_payment' => ['Payment made', "You paid {$amount}{$to}."],
            'make_payment_received' => ['You got paid', "You were paid {$amount}{$from}. It’s in your balance."],
            'request_money_paid' => ['Request paid', "You paid {$amount}{$to} for their request."],
            'request_money_received' => ['Request paid', "You got {$amount}{$from}: they paid your request."],
            'add_money' => ['Money added', "{$amount} is now in your balance."],
            'usdt_send' => [
                'USDT on its way',
                sprintf('%.2f USDT is leaving your wallet for %s on %s.', (float) ($meta['recipient_gets'] ?? $transaction->amount), (string) data_get($meta, 'counterparty.name', 'your address'), (string) ($meta['network_name'] ?? 'its network')),
            ],
            'usdt_send_refund' => ['USDT returned', "Your USDT send didn’t go through, so {$amount} is back in your balance."],
            'rewards_cashback' => [
                'Cashback added',
                sprintf(
                    'You turned %d points into %s, now in your balance.',
                    (int) ($meta['reward_points_redeemed'] ?? 0),
                    $amount,
                ),
            ],
            'bank_transfer' => ['Bank transfer on its way', "Your bank transfer of {$amount}{$to} is being sent. We’ll let you know when it lands."],
            'bank_account_setup_fee' => ['Account details opened', "{$amount} was taken for opening your {$currency} account details."],
            'bank_account_monthly_fee' => ['Monthly fee paid', "{$amount} was taken for this month of your {$currency} account details."],
            'payment' => ['Payment made', "You paid {$amount}{$to}."],
            'bill_pay', 'utility_bill' => [
                'Bill payment on its way',
                sprintf(
                    'Your %s bill of %s is being paid. We’ll let you know when it’s done.',
                    (string) ($meta['biller'] ?? 'utility'),
                    NotificationEmail::money((float) ($meta['payout_amount'] ?? $transaction->amount), (string) ($meta['payout_currency'] ?? $currency)),
                ),
            ],
            'education_fee' => [
                'Fee payment on its way',
                sprintf(
                    'Your %s of %s to %s is being paid. We’ll let you know when it’s done.',
                    (string) ($meta['fee_type'] ?? 'education fee'),
                    NotificationEmail::money((float) ($meta['payout_amount'] ?? $transaction->amount), (string) ($meta['payout_currency'] ?? $currency)),
                    (string) ($meta['institution'] ?? 'the institution'),
                ),
            ],
            'mfs' => [
                'Mobile wallet transfer on its way',
                sprintf(
                    'Your %s of %s to %s is being sent. We’ll let you know when it arrives.',
                    strtolower((string) ($meta['service_type_label'] ?? 'transfer')),
                    NotificationEmail::money((float) ($meta['payout_amount'] ?? $transaction->amount), (string) ($meta['payout_currency'] ?? $currency)),
                    (string) ($meta['provider_name'] ?? $meta['provider'] ?? 'the wallet'),
                ),
            ],
            default => $direction === 'debit'
                ? ['Money out', "{$amount} left your balance{$to}."]
                : ['Money in', "{$amount} was added to your balance{$from}."],
        };
    }
}
