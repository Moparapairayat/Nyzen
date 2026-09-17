<?php

namespace App\Services;

use App\Models\User;
use App\Models\UserBankAccount;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class BankAccountBillingService
{
    public function __construct(
        private readonly UserNotificationService $notifications,
    ) {}

    /**
     * @return array{processed:int,charged:int,failed:int,suspended:int,closed:int,skipped:int}
     */
    public function processDueAccounts(?Carbon $targetDate = null, int $limit = 250): array
    {
        $date = ($targetDate ?? now())->copy()->startOfDay();
        $rows = UserBankAccount::query()
            ->with('user')
            ->whereIn('status', ['active', 'payment_due', 'suspended'])
            ->orderBy('id')
            ->limit(max($limit, 1))
            ->get()
            ->filter(fn (UserBankAccount $account): bool => $this->isAccountDue($account, $date))
            ->values();

        return $this->processAccounts($rows, $date, false);
    }

    /**
     * @return array{processed:int,charged:int,failed:int,suspended:int,closed:int,skipped:int}
     */
    public function processDueAccountsForUser(User $user, ?Carbon $targetDate = null): array
    {
        $date = ($targetDate ?? now())->copy()->startOfDay();
        $rows = UserBankAccount::query()
            ->with('user')
            ->where('user_id', $user->id)
            ->whereIn('status', ['active', 'payment_due', 'suspended'])
            ->orderBy('id')
            ->get()
            ->filter(fn (UserBankAccount $account): bool => $this->isAccountDue($account, $date))
            ->values();

        return $this->processAccounts($rows, $date, false);
    }

    /**
     * @return array{status:string,message:string,account:UserBankAccount}
     */
    public function retryNow(UserBankAccount $account): array
    {
        /** @var UserBankAccount $fresh */
        $fresh = $account->fresh(['user']) ?? $account->load('user');

        return $this->processSingleAccount($fresh, now()->startOfDay(), true);
    }

    /**
     * @param  \Illuminate\Support\Collection<int, UserBankAccount>  $accounts
     * @return array{processed:int,charged:int,failed:int,suspended:int,closed:int,skipped:int}
     */
    private function processAccounts($accounts, Carbon $date, bool $force): array
    {
        $stats = [
            'processed' => 0,
            'charged' => 0,
            'failed' => 0,
            'suspended' => 0,
            'closed' => 0,
            'skipped' => 0,
        ];

        foreach ($accounts as $account) {
            $stats['processed']++;
            $result = $this->processSingleAccount($account, $date, $force);

            if (! isset($stats[$result['status']])) {
                $stats['skipped']++;

                continue;
            }

            $stats[$result['status']]++;
        }

        return $stats;
    }

    /**
     * @return array{status:string,message:string,account:UserBankAccount}
     */
    private function processSingleAccount(UserBankAccount $account, Carbon $date, bool $force): array
    {
        $meta = is_array($account->meta) ? $account->meta : [];
        $billing = is_array($meta['billing'] ?? null) ? $meta['billing'] : [];
        $currency = strtoupper((string) $account->currency);
        $monthlyFee = round((float) ($billing['monthly_fee'] ?? 0), 2);

        if ($monthlyFee <= 0) {
            return [
                'status' => 'skipped',
                'message' => 'Monthly fee is not configured.',
                'account' => $account,
            ];
        }

        $user = $account->user;
        if (! $user instanceof User) {
            return [
                'status' => 'skipped',
                'message' => 'Account user is missing.',
                'account' => $account,
            ];
        }

        if (! $force && ! $this->isAccountDue($account, $date)) {
            return [
                'status' => 'skipped',
                'message' => 'Account is not due yet.',
                'account' => $account,
            ];
        }

        $paymentDueSince = $this->normalizeDateString($billing['payment_due_since'] ?? null);
        $graceExpiresAt = $this->normalizeDateString($billing['grace_expires_at'] ?? null);
        $closureDate = $this->normalizeDateString($billing['closure_date'] ?? null);
        $currentStatus = strtolower((string) $account->status);

        if ($closureDate && Carbon::parse($closureDate)->startOfDay()->lte($date)) {
            return $this->closeAccount($account, $currency, $monthlyFee, $closureDate);
        }

        $walletFlow = $this->walletFlow();
        $wallet = $walletFlow->walletFor($user, $currency);
        $availableBalance = round($walletFlow->displayBalance($wallet, $currency), 2);

        if ($availableBalance < $monthlyFee) {
            return $this->markPaymentLifecycle(
                $account,
                $currency,
                $monthlyFee,
                $availableBalance,
                $date,
                $paymentDueSince,
                $graceExpiresAt,
                $closureDate,
                $currentStatus,
            );
        }

        try {
            $transaction = null;

            DB::transaction(function () use (
                $account,
                $walletFlow,
                $wallet,
                $user,
                $currency,
                $monthlyFee,
                $date,
                &$transaction
            ): void {
                $transaction = $walletFlow->record(
                    $user,
                    $wallet,
                    'bank_account_monthly_fee',
                    'debit',
                    $monthlyFee,
                    0,
                    -$monthlyFee,
                    strtoupper($currency).' bank account monthly fee',
                    [
                        'account_id' => $account->id,
                        'account_currency' => $currency,
                        'counterparty' => [
                            'type' => 'SYSTEM',
                            'name' => 'NyZen Banking',
                        ],
                    ],
                );

                $meta = is_array($account->meta) ? $account->meta : [];
                data_set($meta, 'billing.last_monthly_charge_amount', $monthlyFee);
                data_set($meta, 'billing.last_monthly_charge_currency', $currency);
                data_set($meta, 'billing.last_monthly_charge_reference', $transaction?->tx_ref);
                data_set($meta, 'billing.last_monthly_charge_at', now()->toIso8601String());
                data_set($meta, 'billing.last_monthly_charge_status', 'charged');
                data_set($meta, 'billing.last_reminder_day', null);
                data_set($meta, 'billing.payment_due_amount', 0);
                data_set($meta, 'billing.payment_due_currency', $currency);
                data_set($meta, 'billing.payment_due_since', null);
                data_set($meta, 'billing.grace_expires_at', null);
                data_set($meta, 'billing.closure_date', null);
                data_set($meta, 'billing.next_monthly_charge_date', $date->copy()->addMonth()->toDateString());

                $account->forceFill([
                    'status' => 'active',
                    'meta' => $meta,
                ])->save();
            });

            $account->refresh();
            if (in_array($currentStatus, ['payment_due', 'suspended'], true)) {
                $this->notifications->notify(
                    $user,
                    $currency.' account reactivated',
                    'Your '.$currency.' bank account is active again. The overdue monthly fee was collected successfully.',
                    [
                        'currency' => $currency,
                        'amount' => $monthlyFee,
                        'reference' => 'BA-'.$account->id,
                        'status' => 'active',
                        'transaction_reference' => $transaction?->tx_ref,
                    ],
                    [
                        'category' => 'system',
                        'type' => 'bank_account_reactivated',
                        'send_push' => true,
                        'send_email' => true,
                    ],
                );
            }

            return [
                'status' => 'charged',
                'message' => 'Monthly fee charged successfully.',
                'account' => $account,
            ];
        } catch (ValidationException) {
            return $this->markPaymentLifecycle(
                $account,
                $currency,
                $monthlyFee,
                round($walletFlow->displayBalance($wallet->fresh(), $currency), 2),
                $date,
                $paymentDueSince,
                $graceExpiresAt,
                $closureDate,
                $currentStatus,
            );
        }
    }

    /**
     * @return array{status:string,message:string,account:UserBankAccount}
     */
    private function markPaymentLifecycle(
        UserBankAccount $account,
        string $currency,
        float $monthlyFee,
        float $availableBalance,
        Carbon $date,
        ?string $paymentDueSince,
        ?string $graceExpiresAt,
        ?string $closureDate,
        string $currentStatus,
    ): array {
        $user = $account->user;
        if (! $user instanceof User) {
            return [
                'status' => 'skipped',
                'message' => 'Account user is missing.',
                'account' => $account,
            ];
        }

        $paymentDueSince = $paymentDueSince ?: $date->toDateString();
        $graceExpiresAt = $graceExpiresAt ?: Carbon::parse($paymentDueSince)->addDays(10)->toDateString();
        $closureDate = $closureDate ?: Carbon::parse($paymentDueSince)->addDays(30)->toDateString();
        $overdueDays = max(Carbon::parse($paymentDueSince)->diffInDays($date), 0);

        $newStatus = 'payment_due';
        if ($date->copy()->startOfDay()->gte(Carbon::parse($closureDate)->startOfDay())) {
            return $this->closeAccount($account, $currency, $monthlyFee, $closureDate);
        }
        if ($date->copy()->startOfDay()->gte(Carbon::parse($graceExpiresAt)->startOfDay())) {
            $newStatus = 'suspended';
        }

        $meta = is_array($account->meta) ? $account->meta : [];
        data_set($meta, 'billing.last_monthly_charge_status', $newStatus);
        data_set($meta, 'billing.last_monthly_charge_attempted_at', now()->toIso8601String());
        data_set($meta, 'billing.payment_due_amount', $monthlyFee);
        data_set($meta, 'billing.payment_due_currency', $currency);
        data_set($meta, 'billing.payment_due_since', $paymentDueSince);
        data_set($meta, 'billing.grace_expires_at', $graceExpiresAt);
        data_set($meta, 'billing.closure_date', $closureDate);

        $account->forceFill([
            'status' => $newStatus,
            'meta' => $meta,
        ])->save();

        if ($currentStatus !== $newStatus) {
            $this->notifyLifecycleChange($account, $currency, $monthlyFee, $availableBalance, $newStatus, $graceExpiresAt, $closureDate);
        } else {
            $this->sendReminderIfNeeded($account, $currency, $monthlyFee, $availableBalance, $overdueDays, $graceExpiresAt);
        }

        return [
            'status' => $newStatus === 'suspended' ? 'suspended' : 'failed',
            'message' => $newStatus === 'suspended'
                ? 'Account suspended after unpaid grace period.'
                : 'Monthly fee payment is due.',
            'account' => $account->fresh(),
        ];
    }

    /**
     * @return array{status:string,message:string,account:UserBankAccount}
     */
    private function closeAccount(UserBankAccount $account, string $currency, float $monthlyFee, string $closureDate): array
    {
        $user = $account->user;
        $meta = is_array($account->meta) ? $account->meta : [];
        data_set($meta, 'billing.last_monthly_charge_status', 'closed');
        data_set($meta, 'billing.closed_at', now()->toIso8601String());
        data_set($meta, 'billing.closure_date', $closureDate);

        $account->forceFill([
            'status' => 'closed',
            'is_default' => false,
            'meta' => $meta,
        ])->save();

        if ($user instanceof User) {
            $replacementDefault = UserBankAccount::query()
                ->where('user_id', $user->id)
                ->where('id', '!=', $account->id)
                ->where('status', 'active')
                ->latest('id')
                ->first();
            if ($replacementDefault instanceof UserBankAccount) {
                $replacementDefault->forceFill(['is_default' => true])->save();
            }

            $this->notifications->notify(
                $user,
                $currency.' account closed',
                'Your '.$currency.' bank account was closed because the overdue monthly fee remained unpaid for 30 days.',
                [
                    'currency' => $currency,
                    'amount' => $monthlyFee,
                    'reference' => 'BA-'.$account->id,
                    'status' => 'closed',
                ],
                [
                    'category' => 'system',
                    'type' => 'bank_account_closed_for_nonpayment',
                    'send_push' => true,
                    'send_email' => true,
                ],
            );
        }

        return [
            'status' => 'closed',
            'message' => 'Account closed after unpaid billing period.',
            'account' => $account->fresh(),
        ];
    }

    private function notifyLifecycleChange(
        UserBankAccount $account,
        string $currency,
        float $monthlyFee,
        float $availableBalance,
        string $status,
        string $graceExpiresAt,
        string $closureDate,
    ): void {
        $user = $account->user;
        if (! $user instanceof User) {
            return;
        }

        if ($status === 'payment_due') {
            $this->notifications->notify(
                $user,
                $currency.' account billing due',
                sprintf(
                    'Your monthly %s account fee of %s could not be collected. Add wallet funds before %s to avoid suspension.',
                    $currency,
                    number_format($monthlyFee, 2).' '.$currency,
                    $graceExpiresAt,
                ),
                [
                    'currency' => $currency,
                    'amount' => $monthlyFee,
                    'available_balance' => $availableBalance,
                    'reference' => 'BA-'.$account->id,
                    'status' => 'payment_due',
                    'grace_expires_at' => $graceExpiresAt,
                    'closure_date' => $closureDate,
                ],
                [
                    'category' => 'system',
                    'type' => 'bank_account_payment_due',
                    'send_push' => true,
                    'send_email' => true,
                ],
            );

            return;
        }

        if ($status === 'suspended') {
            $this->notifications->notify(
                $user,
                $currency.' account suspended',
                sprintf(
                    'Your %s bank account is now suspended because the overdue monthly fee of %s was not paid within the 10-day grace period.',
                    $currency,
                    number_format($monthlyFee, 2).' '.$currency,
                ),
                [
                    'currency' => $currency,
                    'amount' => $monthlyFee,
                    'reference' => 'BA-'.$account->id,
                    'status' => 'suspended',
                    'closure_date' => $closureDate,
                ],
                [
                    'category' => 'system',
                    'type' => 'bank_account_suspended',
                    'send_push' => true,
                    'send_email' => true,
                ],
            );
        }
    }

    private function sendReminderIfNeeded(
        UserBankAccount $account,
        string $currency,
        float $monthlyFee,
        float $availableBalance,
        int $overdueDays,
        string $graceExpiresAt,
    ): void {
        $user = $account->user;
        if (! $user instanceof User) {
            return;
        }

        $meta = is_array($account->meta) ? $account->meta : [];
        $lastReminderDay = (int) data_get($meta, 'billing.last_reminder_day', 0);
        $reminderDay = collect([9, 7, 3])
            ->first(fn (int $day): bool => $overdueDays >= $day && $day > $lastReminderDay);

        if (! $reminderDay) {
            return;
        }

        data_set($meta, 'billing.last_reminder_day', $reminderDay);
        $account->forceFill(['meta' => $meta])->save();

        $this->notifications->notify(
            $user,
            $currency.' billing reminder',
            sprintf(
                'Your monthly %s account fee of %s is still unpaid. Add funds and retry billing before %s to avoid suspension.',
                $currency,
                number_format($monthlyFee, 2).' '.$currency,
                $graceExpiresAt,
            ),
            [
                'currency' => $currency,
                'amount' => $monthlyFee,
                'available_balance' => $availableBalance,
                'reference' => 'BA-'.$account->id,
                'status' => 'payment_due',
                'reminder_day' => $reminderDay,
                'grace_expires_at' => $graceExpiresAt,
            ],
            [
                'category' => 'system',
                'type' => 'bank_account_payment_reminder',
                'send_push' => true,
                'send_email' => true,
            ],
        );
    }

    private function isAccountDue(UserBankAccount $account, Carbon $date): bool
    {
        $meta = is_array($account->meta) ? $account->meta : [];
        $dueDate = $this->normalizeDateString(data_get($meta, 'billing.next_monthly_charge_date'));
        $status = strtolower((string) $account->status);

        if ($status === 'payment_due' || $status === 'suspended') {
            return true;
        }

        if (! $dueDate) {
            return false;
        }

        return Carbon::parse($dueDate)->startOfDay()->lte($date);
    }

    private function normalizeDateString(mixed $value): ?string
    {
        if (! is_string($value) || trim($value) === '') {
            return null;
        }

        try {
            return Carbon::parse($value)->toDateString();
        } catch (\Throwable) {
            return null;
        }
    }

    private function walletFlow(): WalletFlowService
    {
        return app(WalletFlowService::class);
    }
}
