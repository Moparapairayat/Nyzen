<?php

namespace App\Services;

use App\Models\Transaction;
use App\Models\User;
use App\Models\Wallet;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use RuntimeException;

class WalletFlowService
{
    public function __construct(
        private readonly WalletCurrencyService $currencies,
        private readonly UserNotificationService $notifications,
        private readonly TransactionDomainSyncService $domainSync,
    ) {}

    public function walletFor(User $user, ?string $currency = null): Wallet
    {
        $wallet = $this->primaryWallet($user);
        $wallet->setAttribute(
            'requested_currency',
            $this->currencies->activeWalletCurrency($user, $currency),
        );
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
        $wallet = $this->primaryWallet($user);
        $baseCurrency = strtoupper((string) $wallet->currency);
        $baseBalance = round((float) $wallet->balance, 2);
        $displayBalance = $this->convertAmount($baseBalance, $baseCurrency, $activeCurrency);

        $walletPayload = collect($this->currencies->supportedWalletCodes())
            ->map(function (string $code) use ($wallet, $baseCurrency, $baseBalance, $activeCurrency): array {
                $convertedBalance = $this->convertAmount($baseBalance, $baseCurrency, $code);

                return [
                    'id' => $wallet->id,
                    'currency' => $code,
                    'available_balance' => $convertedBalance,
                    'current_balance' => $convertedBalance,
                    'ledger_balance' => $convertedBalance,
                    'balance' => $convertedBalance,
                    'display_balance' => $this->convertAmount($convertedBalance, $code, $activeCurrency),
                    'rate_to_active' => $this->currencies->rate($code, $activeCurrency),
                    'status' => $code === $activeCurrency ? (string) $wallet->status : 'enabled',
                    'is_active' => $code === $activeCurrency,
                    'is_enabled' => true,
                    'source_currency' => $baseCurrency,
                ];
            })
            ->values()
            ->all();

        return [
            'wallet' => [
                'id' => $wallet->id,
                'available_balance' => $displayBalance,
                'current_balance' => $displayBalance,
                'ledger_balance' => $displayBalance,
                'balance' => $displayBalance,
                'currency' => $activeCurrency,
                'status' => (string) $wallet->status,
                'source_currency' => $baseCurrency,
                'source_balance' => $baseBalance,
            ],
            'active_currency' => $activeCurrency,
            'total_balance' => $displayBalance,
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
     * Consolidate every existing wallet balance into a single target-currency wallet.
     *
     * @return array{
     *   active_currency:string,
     *   total_balance:float,
     *   wallets:list<array<string, mixed>>,
     *   supported_currencies:list<array<string, mixed>>
     * }
     */
    public function consolidateBalances(User $user, string $targetCurrency): array
    {
        $resolvedCurrency = $this->currencies->activeWalletCurrency($user, $targetCurrency);
        $this->consolidateToCurrency($user, $resolvedCurrency);

        return $this->summarizeWallets($user->fresh(), $resolvedCurrency);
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

        return DB::transaction(function () use (
            $user,
            $wallet,
            $type,
            $direction,
            $amount,
            $fee,
            $walletDelta,
            $description,
            $meta,
            $status
        ): Transaction {
            $transactionCurrency = $this->transactionCurrencyForWallet($user, $wallet);
            $convertedWalletDelta = $this->convertWalletDelta(
                $walletDelta,
                $transactionCurrency,
                (string) $wallet->currency,
            );
            $currentBalance = (float) $wallet->balance;
            $nextBalance = $currentBalance + $convertedWalletDelta;
            if ($nextBalance < 0) {
                throw ValidationException::withMessages([
                    'amount' => ['Insufficient balance.'],
                ]);
            }

            $wallet->update([
                'balance' => round($nextBalance, 2),
            ]);

            $transaction = Transaction::create([
                'user_id' => $user->id,
                'wallet_id' => $wallet->id,
                'tx_ref' => $this->makeRef('TXN'),
                'type' => $type,
                'direction' => $direction,
                'amount' => round($amount, 2),
                'fee' => round($fee, 2),
                'net_amount' => round(abs($walletDelta), 2),
                'currency' => $transactionCurrency,
                'status' => $status,
                'description' => $description,
                'meta' => $this->augmentMetaWithLedgerContext(
                    $meta,
                    (string) $wallet->currency,
                    $transactionCurrency,
                    $convertedWalletDelta,
                ),
            ]);

            // Keep the operational table in the same transaction as the ledger write.
            $this->domainSync->sync($transaction);

            $this->createTransactionNotification($user, $transaction);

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

    private function primaryWallet(User $user): Wallet
    {
        $preferredCurrency = $this->currencies->activeWalletCurrency($user);
        $wallets = Wallet::query()
            ->where('user_id', $user->id)
            ->orderBy('id')
            ->get();

        if ($wallets->isEmpty()) {
            return Wallet::query()->create([
                'user_id' => $user->id,
                'currency' => $preferredCurrency,
                'balance' => 0,
                'status' => 'active',
            ]);
        }

        $activeWallet = $wallets->first(
            fn (Wallet $wallet): bool => strtolower((string) $wallet->status) === 'active',
        );
        $primary = $activeWallet instanceof Wallet
            ? $activeWallet
            : ($wallets->sortByDesc('id')->first() instanceof Wallet ? $wallets->sortByDesc('id')->first() : null);

        if (! $primary instanceof Wallet) {
            return Wallet::query()->create([
                'user_id' => $user->id,
                'currency' => $preferredCurrency,
                'balance' => 0,
                'status' => 'active',
            ]);
        }

        $nonArchivedCount = $wallets->filter(
            fn (Wallet $wallet): bool => strtolower((string) $wallet->status) !== 'archived',
        )->count();
        $positiveCount = $wallets->filter(
            fn (Wallet $wallet): bool => round((float) $wallet->balance, 2) > 0,
        )->count();

        if ($wallets->count() > 1 && ($nonArchivedCount > 1 || $positiveCount > 1)) {
            return $this->consolidateToCurrency($user, $preferredCurrency);
        }

        if (strtolower((string) $primary->status) !== 'active') {
            $primary->forceFill(['status' => 'active'])->save();
        }

        return $primary->fresh();
    }

    private function consolidateToCurrency(User $user, string $targetCurrency): Wallet
    {
        return DB::transaction(function () use ($user, $targetCurrency): Wallet {
            $targetCurrency = $this->currencies->normalizeWalletCurrency($targetCurrency);
            $wallets = Wallet::query()
                ->where('user_id', $user->id)
                ->lockForUpdate()
                ->orderBy('id')
                ->get();

            $targetWallet = $wallets->first(
                fn (Wallet $wallet): bool => strtoupper((string) $wallet->currency) === $targetCurrency,
            );
            $activeWallet = $wallets->first(
                fn (Wallet $wallet): bool => strtolower((string) $wallet->status) === 'active',
            );
            $latestWallet = $wallets->sortByDesc('id')->first();
            $primary = $targetWallet instanceof Wallet
                ? $targetWallet
                : ($activeWallet instanceof Wallet ? $activeWallet : $latestWallet);

            if (! $primary instanceof Wallet) {
                return Wallet::query()->create([
                    'user_id' => $user->id,
                    'currency' => $targetCurrency,
                    'balance' => 0,
                    'status' => 'active',
                ]);
            }

            $combinedBalance = 0.0;
            foreach ($wallets as $wallet) {
                $balance = round((float) $wallet->balance, 2);
                if ($balance <= 0) {
                    continue;
                }

                $combinedBalance += $this->convertAmount(
                    $balance,
                    (string) $wallet->currency,
                    $targetCurrency,
                );
            }

            foreach ($wallets as $wallet) {
                if ($wallet->id === $primary->id) {
                    continue;
                }

                $wallet->forceFill([
                    'balance' => 0,
                    'status' => 'archived',
                ])->save();
            }

            $primary->forceFill([
                'currency' => $targetCurrency,
                'balance' => round($combinedBalance, 2),
                'status' => 'active',
            ])->save();

            return $primary->fresh();
        });
    }

    private function transactionCurrencyForWallet(User $user, Wallet $wallet): string
    {
        return $this->currencies->normalizeWalletCurrency(
            (string) ($wallet->getAttribute('requested_currency') ?? ''),
            $this->currencies->activeWalletCurrency($user, (string) $wallet->currency),
        );
    }

    private function convertWalletDelta(float $walletDelta, string $fromCurrency, string $toCurrency): float
    {
        if ($fromCurrency === $toCurrency) {
            return round($walletDelta, 2);
        }

        $absolute = $this->convertAmount(abs($walletDelta), $fromCurrency, $toCurrency);

        return round($walletDelta < 0 ? -$absolute : $absolute, 2);
    }

    /**
     * @param  array<string, mixed>  $meta
     * @return array<string, mixed>|null
     */
    private function augmentMetaWithLedgerContext(
        array $meta,
        string $walletCurrency,
        string $transactionCurrency,
        float $ledgerDelta,
    ): ?array {
        if ($transactionCurrency !== $walletCurrency) {
            $meta['ledger_currency'] = strtoupper($walletCurrency);
            $meta['ledger_delta'] = round($ledgerDelta, 2);
        }

        return $meta !== [] ? $meta : null;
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
