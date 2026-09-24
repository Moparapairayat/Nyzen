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
     *   active_currency:string,
     *   total_balance:float,
     *   wallets:list<array<string, mixed>>,
     *   supported_currencies:list<array<string, mixed>>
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
    ): Transaction {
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
            $status
        ): Transaction {
            $ledgerWallet = $this->openedLedgerWallet($user, $currency);
            // Until each flow posts its own counter-accounts (fees, provider
            // float, the other user), the other side of a wallet movement is
            // the per-currency clearing account.
            $clearing = $this->ledger->system(LedgerService::PURPOSE_CLEARING, $currency);

            try {
                $entry = $this->ledger->post(
                    'wallet_'.$type,
                    $direction === 'debit'
                        ? [Leg::debit($ledgerWallet, $moved), Leg::credit($clearing, $moved)]
                        : [Leg::debit($clearing, $moved), Leg::credit($ledgerWallet, $moved)],
                    $user,
                    null,
                    $description,
                    ['type' => $type],
                );
            } catch (InsufficientFundsException) {
                throw ValidationException::withMessages([
                    'amount' => ['Insufficient balance.'],
                ]);
            }

            $currencyWallet = $this->syncWalletMirror($user, $currency);

            $transaction = Transaction::create([
                'user_id' => $user->id,
                'wallet_id' => $currencyWallet->id,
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
                try {
                    app(LoanBillingService::class)->processDueLoansForUser($user);
                } catch (\Throwable) {
                    // Do not block successful credit flows if loan billing retry fails.
                }
                try {
                    app(SavingsService::class)->processDuePlansForUser($user);
                } catch (\Throwable) {
                    // Do not block successful credit flows if savings billing retry fails.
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
                'currency' => (string) $transaction->currency,
                'status' => (string) $transaction->status,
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
        $amount = number_format((float) $transaction->amount, 2, '.', '');
        $currency = strtoupper((string) $transaction->currency);
        $type = strtolower((string) $transaction->type);
        $direction = strtolower((string) $transaction->direction);
        $meta = is_array($transaction->meta) ? $transaction->meta : [];

        return match ($type) {
            'transfer' => ['Transfer sent', "You sent {$amount} {$currency}."],
            'transfer_receive' => ['Money received', "You received {$amount} {$currency}."],
            'request_money_paid' => ['Request paid', "You paid a request of {$amount} {$currency}."],
            'request_money_received' => ['Request received', "You received {$amount} {$currency} from a money request."],
            'add_money' => ['Wallet funded', "Your wallet was funded with {$amount} {$currency}."],
            'rewards_cashback' => [
                'Rewards cashback credited',
                sprintf(
                    'You redeemed %d points and %.2f %s was credited to your wallet.',
                    (int) ($meta['reward_points_redeemed'] ?? 0),
                    (float) $transaction->amount,
                    strtoupper((string) $transaction->currency),
                ),
            ],
            'gift_card' => [
                'Gift card issued',
                sprintf(
                    'Your %s gift card for %s was issued and sent to %s.',
                    (string) ($meta['brand_name'] ?? 'digital'),
                    number_format((float) ($meta['recipient_total'] ?? $transaction->amount), 2, '.', '').' '
                    .strtoupper((string) ($meta['recipient_currency'] ?? $transaction->currency)),
                    (string) ($meta['recipient_email'] ?? 'the selected recipient'),
                ),
            ],
            'donation' => [
                'Donation committed',
                sprintf(
                    'Your donation of %.2f %s was committed to %s.',
                    (float) $transaction->amount,
                    $currency,
                    (string) ($meta['campaign_name'] ?? data_get($meta, 'counterparty.name') ?? 'the selected campaign'),
                ),
            ],
            'bank_transfer' => ['Bank transfer submitted', "Your bank transfer request for {$amount} {$currency} is now under manual processing."],
            'remittance' => [
                'Remittance submitted',
                sprintf(
                    'Your remittance request for %.2f %s to %s has been submitted for manual processing.',
                    (float) ($meta['recipient_gets'] ?? $transaction->amount),
                    strtoupper((string) ($meta['payout_currency'] ?? $transaction->currency)),
                    (string) ($meta['corridor_country'] ?? $meta['country'] ?? 'the selected country'),
                ),
            ],
            'loan' => [
                'Loan disbursed',
                sprintf(
                    'Your %s loan was approved and %.2f %s was credited to your wallet.',
                    (string) ($meta['offer_label'] ?? 'NyZen'),
                    (float) ($meta['wallet_credit_amount'] ?? $transaction->amount),
                    strtoupper((string) ($meta['wallet_credit_currency'] ?? $transaction->currency)),
                ),
            ],
            'loan_repayment' => [
                'Loan repayment received',
                sprintf(
                    'Your NyZen loan repayment of %.2f %s was recorded successfully.',
                    (float) ($meta['repayment_bdt'] ?? $transaction->amount),
                    strtoupper((string) ($meta['repayment_bdt_currency'] ?? 'BDT')),
                ),
            ],
            'bank_account_setup_fee' => ['Bank account setup fee charged', "A setup fee of {$amount} {$currency} was charged for your bank account."],
            'bank_account_monthly_fee' => ['Bank account monthly fee charged', "A monthly fee of {$amount} {$currency} was charged for your bank account."],
            'make_payment', 'payment' => ['Payment completed', "Payment of {$amount} {$currency} completed."],
            'bill_pay', 'utility_bill' => [
                'Bill payment submitted',
                sprintf(
                    'Your %s bill payment request for %.2f %s has been submitted for processing.',
                    (string) ($meta['biller'] ?? 'utility'),
                    (float) ($meta['payout_amount'] ?? $transaction->amount),
                    strtoupper((string) ($meta['payout_currency'] ?? $transaction->currency)),
                ),
            ],
            'education_fee' => [
                'Education fee submitted',
                sprintf(
                    'Your %s payment request for %.2f %s has been submitted to %s for processing.',
                    (string) ($meta['fee_type'] ?? 'education fee'),
                    (float) ($meta['payout_amount'] ?? $transaction->amount),
                    strtoupper((string) ($meta['payout_currency'] ?? $transaction->currency)),
                    (string) ($meta['institution'] ?? 'the institution'),
                ),
            ],
            'microfinance' => [
                'Microfinance payment submitted',
                sprintf(
                    'Your %s request for %.2f %s was submitted to %s for member processing.',
                    (string) ($meta['payment_type'] ?? 'microfinance payment'),
                    (float) ($meta['payout_amount'] ?? $transaction->amount),
                    strtoupper((string) ($meta['payout_currency'] ?? $transaction->currency)),
                    (string) ($meta['provider_name'] ?? $meta['provider'] ?? 'the institution'),
                ),
            ],
            'mfs' => [
                'MFS transfer submitted',
                sprintf(
                    'Your %s request for %.2f %s to %s was submitted for manual wallet processing.',
                    (string) ($meta['service_type_label'] ?? $meta['service_type'] ?? 'MFS transfer'),
                    (float) ($meta['payout_amount'] ?? $transaction->amount),
                    strtoupper((string) ($meta['payout_currency'] ?? $transaction->currency)),
                    (string) ($meta['provider_name'] ?? $meta['provider'] ?? 'the selected provider'),
                ),
            ],
            'investment' => [
                'Investment activated',
                sprintf(
                    'Your %s investment is active with %.2f %s locked for the selected portfolio.',
                    (string) ($meta['offer_label'] ?? 'NyZen'),
                    (float) ($meta['principal_bdt'] ?? $transaction->amount),
                    strtoupper((string) ($meta['principal_currency'] ?? 'BDT')),
                ),
            ],
            'investment_return' => [
                'Investment profit paid',
                sprintf(
                    'A profit payout of %.2f %s was credited from your %s investment.',
                    (float) ($meta['payout_amount'] ?? $transaction->amount),
                    strtoupper((string) ($meta['payout_currency'] ?? $transaction->currency)),
                    (string) ($meta['offer_label'] ?? 'NyZen'),
                ),
            ],
            'investment_maturity' => [
                'Investment matured',
                sprintf(
                    'Your %s investment matured and %.2f %s was released to your wallet.',
                    (string) ($meta['offer_label'] ?? 'NyZen'),
                    (float) ($meta['payout_amount'] ?? $transaction->amount),
                    strtoupper((string) ($meta['payout_currency'] ?? $transaction->currency)),
                ),
            ],
            'investment_exit' => [
                'Investment closed early',
                sprintf(
                    'Your %s investment was closed early and %.2f %s was credited back to your wallet.',
                    (string) ($meta['offer_label'] ?? 'NyZen'),
                    (float) ($meta['payout_amount'] ?? $transaction->amount),
                    strtoupper((string) ($meta['payout_currency'] ?? $transaction->currency)),
                ),
            ],
            'investment_cancel' => [
                'Investment cancelled',
                sprintf(
                    'Your %s investment was cancelled during cooling-off and %.2f %s was returned to your wallet.',
                    (string) ($meta['offer_label'] ?? 'NyZen'),
                    (float) ($meta['payout_amount'] ?? $transaction->amount),
                    strtoupper((string) ($meta['payout_currency'] ?? $transaction->currency)),
                ),
            ],
            'savings' => [
                'Savings plan opened',
                sprintf(
                    'Your %s plan was opened with an opening contribution of %.2f %s.',
                    (string) ($meta['plan_name'] ?? 'NyZen DPS'),
                    (float) ($meta['monthly_amount_bdt'] ?? $transaction->amount),
                    'BDT',
                ),
            ],
            'savings_contribution' => [
                'Savings contribution received',
                sprintf(
                    'Installment %d for %s was collected successfully.',
                    (int) ($meta['installment_number'] ?? 1),
                    (string) ($meta['plan_name'] ?? 'your savings plan'),
                ),
            ],
            'savings_maturity' => [
                'Savings matured',
                sprintf(
                    'Your %s plan matured and %.2f %s was credited to your wallet.',
                    (string) ($meta['plan_name'] ?? 'NyZen DPS'),
                    (float) ($meta['payout_amount_wallet'] ?? $transaction->amount),
                    strtoupper((string) ($meta['payout_currency'] ?? $transaction->currency)),
                ),
            ],
            default => $direction === 'debit'
                ? ['Debit transaction', "A debit of {$amount} {$currency} was recorded."]
                : ['Credit transaction', "A credit of {$amount} {$currency} was recorded."],
        };
    }
}
