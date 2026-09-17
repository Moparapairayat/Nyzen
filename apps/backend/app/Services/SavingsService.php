<?php

namespace App\Services;

use App\Models\KycSubmission;
use App\Models\SavingsPlan;
use App\Models\SavingsPlanEvent;
use App\Models\ServiceCatalogItem;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class SavingsService
{
    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly UserNotificationService $notifications,
        private readonly PiiProtectionService $pii,
    ) {}

    public function dashboard(User $user, ?string $displayCurrency = null): array
    {
        $this->processDuePlansForUser($user);

        $activeCurrency = $this->walletFlow->resolveCurrency($user, $displayCurrency);
        $eligibility = $this->eligibility($user, $activeCurrency);
        $plans = $this->plansQuery($user)
            ->whereIn('status', ['active', 'payment_due', 'paused'])
            ->orderByDesc('created_at')
            ->limit(8)
            ->get();

        return [
            'eligibility' => $eligibility,
            'summary' => $this->summary($user, $activeCurrency),
            'partners' => $this->partners($user, $activeCurrency),
            'tenures' => $this->allSupportedTenures(),
            'active_plans' => $plans
                ->map(fn (SavingsPlan $plan): array => $this->serializePlan($plan, $activeCurrency))
                ->values()
                ->all(),
            'recent_activity' => $this->recentActivity($user, $activeCurrency, 6),
        ];
    }

    public function eligibility(User $user, ?string $displayCurrency = null): array
    {
        $activeCurrency = $this->walletFlow->resolveCurrency($user, $displayCurrency);
        $wallet = $this->walletFlow->walletFor($user, $activeCurrency);
        $countryCode = strtoupper(trim((string) ($user->country_code ?? '')));
        $kycStatus = KycSubmission::effectiveStatusForUser((int) $user->id);
        $kycApproved = KycSubmission::isApprovedStatus($kycStatus);

        $missing = [];
        if (trim((string) ($user->name ?? '')) === '') {
            $missing[] = 'full_name';
        }
        if (trim((string) ($user->email ?? '')) === '') {
            $missing[] = 'email';
        }
        if (trim((string) ($user->address ?? '')) === '') {
            $missing[] = 'address';
        }
        if ($countryCode === '') {
            $missing[] = 'country';
        }

        $profileReady = $missing === [];
        $countryEligible = $countryCode === 'BD';
        $eligible = $kycApproved && $profileReady && $countryEligible;
        $reason = $eligible
            ? 'Eligible to open a Bangladesh DPS savings plan.'
            : (! $countryEligible
                ? 'Savings is currently available for Bangladesh accounts only.'
                : ($kycApproved
                    ? 'Complete your profile to access Bangladesh DPS savings.'
                    : 'Main KYC approval is required before opening a savings plan.'));

        return [
            'eligible' => $eligible,
            'reason' => $reason,
            'kyc_status' => $kycStatus,
            'country_code' => $countryCode ?: null,
            'country_eligible' => $countryEligible,
            'profile_ready' => $profileReady,
            'missing_fields' => $missing,
            'active_currency' => $activeCurrency,
            'available_wallet_balance' => round($this->walletFlow->displayBalance($wallet, $activeCurrency), 2),
            'available_wallet_currency' => $activeCurrency,
        ];
    }

    public function partners(User $user, ?string $displayCurrency = null): array
    {
        $activeCurrency = $this->walletFlow->resolveCurrency($user, $displayCurrency);

        return $this->catalog()
            ->map(function (ServiceCatalogItem $item) use ($activeCurrency): array {
                $meta = is_array($item->meta) ? $item->meta : [];
                $supportedTenures = collect((array) ($meta['supported_tenures'] ?? []))
                    ->map(fn ($value): int => (int) $value)
                    ->filter(fn (int $value): bool => $value > 0)
                    ->values()
                    ->all();
                $rates = collect((array) ($meta['rate_by_tenure'] ?? []))
                    ->mapWithKeys(fn ($value, $key): array => [(string) $key => round((float) $value, 2)])
                    ->all();
                $minAmountBdt = round((float) ($meta['min_amount_bdt'] ?? 0), 2);
                $maxAmountBdt = round((float) ($meta['max_amount_bdt'] ?? 0), 2);

                return [
                    'id' => (string) ($item->code ?: ('savings-partner-'.$item->id)),
                    'code' => (string) ($item->code ?: ('savings-partner-'.$item->id)),
                    'name' => (string) $item->title,
                    'subtitle' => (string) ($item->subtitle ?? ''),
                    'badge' => (string) ($meta['badge'] ?? 'Bank Partner'),
                    'description' => (string) ($meta['description'] ?? $item->subtitle ?? ''),
                    'color' => (string) ($meta['color'] ?? '#10B981'),
                    'country_code' => (string) ($meta['country_code'] ?? 'BD'),
                    'min_amount_bdt' => $minAmountBdt,
                    'max_amount_bdt' => $maxAmountBdt,
                    'min_amount_wallet' => $this->walletFlow->convertAmount($minAmountBdt, 'BDT', $activeCurrency),
                    'max_amount_wallet' => $this->walletFlow->convertAmount($maxAmountBdt, 'BDT', $activeCurrency),
                    'wallet_currency' => $activeCurrency,
                    'deposit_options' => collect((array) ($meta['deposit_options'] ?? []))
                        ->map(fn ($value): float => round((float) $value, 2))
                        ->filter(fn (float $value): bool => $value > 0)
                        ->values()
                        ->all(),
                    'supported_tenures' => $supportedTenures,
                    'rate_by_tenure' => $rates,
                    'best_rate' => $this->bestRate($rates),
                    'rate' => sprintf('%.2f%% p.a.', $this->bestRate($rates)),
                    'grace_days' => max(1, (int) ($meta['grace_days'] ?? 10)),
                    'maturity_eta' => (string) ($meta['maturity_eta'] ?? 'Payout on scheduled maturity date'),
                ];
            })
            ->values()
            ->all();
    }

    public function preview(User $user, array $input, ?string $displayCurrency = null): array
    {
        $activeCurrency = $this->walletFlow->resolveCurrency($user, $displayCurrency);
        $eligibility = $this->eligibility($user, $activeCurrency);
        if (! (bool) ($eligibility['eligible'] ?? false)) {
            throw ValidationException::withMessages([
                'partner_id' => [(string) ($eligibility['reason'] ?? 'Savings is not available for this account.')],
            ]);
        }

        $partner = $this->resolvePartner($input);
        if ($partner === null) {
            throw ValidationException::withMessages([
                'partner_id' => ['Selected savings partner is unavailable.'],
            ]);
        }

        $quote = $this->buildQuote($user, $partner, $input, $activeCurrency);
        $wallet = $this->walletFlow->walletFor($user, $activeCurrency);
        $availableBalance = round($this->walletFlow->displayBalance($wallet, $activeCurrency), 2);

        return [
            'eligibility' => $eligibility,
            'partner' => $partner,
            'quote' => array_merge($quote, [
                'available_balance' => $availableBalance,
            ]),
        ];
    }

    public function calculate(User $user, array $input, ?string $displayCurrency = null): array
    {
        $activeCurrency = $this->walletFlow->resolveCurrency($user, $displayCurrency);
        $partner = $this->resolvePartner($input);
        if ($partner === null) {
            throw ValidationException::withMessages([
                'partner_id' => ['Selected savings partner is unavailable.'],
            ]);
        }

        return [
            'partner' => $partner,
            'quote' => $this->buildQuote($user, $partner, $input, $activeCurrency),
        ];
    }

    public function create(User $user, array $input): array
    {
        $hashedPin = (string) ($user->transaction_pin ?? '');
        $pin = trim((string) ($input['pin'] ?? ''));
        if ($hashedPin !== '' && ($pin === '' || ! Hash::check($pin, $hashedPin))) {
            throw ValidationException::withMessages([
                'pin' => ['Invalid transaction pin.'],
            ]);
        }

        $activeCurrency = $this->walletFlow->resolveCurrency($user, isset($input['currency']) ? (string) $input['currency'] : null);
        $preview = $this->preview($user, $input, $activeCurrency);
        $quote = (array) ($preview['quote'] ?? []);
        $partner = (array) ($preview['partner'] ?? []);
        $wallet = $this->walletFlow->walletFor($user, $activeCurrency);
        $availableBalance = round($this->walletFlow->displayBalance($wallet, $activeCurrency), 2);
        if ($availableBalance + 0.00001 < (float) ($quote['opening_debit'] ?? 0)) {
            throw ValidationException::withMessages([
                'monthly_amount_bdt' => [
                    sprintf(
                        'Insufficient balance. You need %.2f %s to start this savings plan. Your available balance is %.2f %s.',
                        (float) ($quote['opening_debit'] ?? 0),
                        $activeCurrency,
                        $availableBalance,
                        $activeCurrency,
                    ),
                ],
            ]);
        }

        return DB::transaction(function () use ($user, $wallet, $input, $quote, $partner, $activeCurrency): array {
            $reference = $this->generatePlanReference();
            $accountNumber = $this->generateAccountNumber();
            $startedAt = Carbon::parse((string) $quote['start_date'])->startOfDay();
            $nextDebitAt = Carbon::parse((string) $quote['next_debit_at']);
            $maturityAt = Carbon::parse((string) $quote['maturity_at']);

            $transaction = $this->walletFlow->record(
                $user,
                $wallet,
                'savings',
                'debit',
                (float) $quote['opening_debit'],
                0,
                -(float) $quote['opening_debit'],
                'NyZen DPS opening contribution',
                [
                    'savings_reference' => $reference,
                    'account_number' => $accountNumber,
                    'partner_code' => $partner['id'],
                    'partner_name' => $partner['name'],
                    'plan_name' => $quote['plan_name'],
                    'monthly_amount_bdt' => (float) $quote['monthly_amount_bdt'],
                    'tenure_months' => (int) $quote['tenure_months'],
                    'annual_rate' => (float) $quote['annual_rate'],
                    'opening_debit' => (float) $quote['opening_debit'],
                    'wallet_currency' => $activeCurrency,
                    'total_contribution_bdt' => (float) $quote['total_contribution_bdt'],
                    'expected_profit_bdt' => (float) $quote['expected_profit_bdt'],
                    'estimated_maturity_bdt' => (float) $quote['estimated_maturity_bdt'],
                    'auto_pay' => (bool) $quote['auto_pay'],
                    'start_date' => $startedAt->toDateString(),
                    'next_debit_at' => $nextDebitAt->toIso8601String(),
                    'maturity_at' => $maturityAt->toIso8601String(),
                    'note' => $input['note'] ?? null,
                    'timeline' => $this->timelineSnapshot('active', $startedAt, $nextDebitAt, $maturityAt),
                ],
                'active',
            );

            $plan = SavingsPlan::query()->create([
                'user_id' => $user->id,
                'reference' => $reference,
                'account_number' => $accountNumber,
                ...$this->pii->identifier('account_number', $accountNumber),
                'partner_code' => (string) $partner['id'],
                'partner_name' => (string) $partner['name'],
                'plan_name' => (string) $quote['plan_name'],
                'badge' => (string) ($partner['badge'] ?? ''),
                'country_code' => 'BD',
                'monthly_amount_bdt' => (float) $quote['monthly_amount_bdt'],
                'wallet_opening_debit_amount' => (float) $quote['opening_debit'],
                'wallet_opening_debit_currency' => $activeCurrency,
                'annual_rate' => (float) $quote['annual_rate'],
                'tenure_months' => (int) $quote['tenure_months'],
                'installments_paid' => 1,
                'total_contributed_bdt' => (float) $quote['monthly_amount_bdt'],
                'expected_profit_bdt' => (float) $quote['expected_profit_bdt'],
                'estimated_maturity_bdt' => (float) $quote['estimated_maturity_bdt'],
                'auto_pay' => (bool) $quote['auto_pay'],
                'status' => 'active',
                'started_at' => $startedAt,
                'next_debit_at' => $nextDebitAt,
                'last_debit_at' => $startedAt,
                'grace_expires_at' => null,
                'maturity_at' => $maturityAt,
                'matured_at' => null,
                'last_missed_at' => null,
                'meta' => [
                    'note' => $input['note'] ?? null,
                    'description' => $partner['description'] ?? null,
                    'grace_days' => (int) ($partner['grace_days'] ?? 10),
                    'maturity_eta' => (string) ($partner['maturity_eta'] ?? 'Payout on scheduled maturity date'),
                    'created_transaction_id' => $transaction->id,
                    'created_transaction_reference' => $transaction->tx_ref,
                    'timeline' => $this->timelineSnapshot('active', $startedAt, $nextDebitAt, $maturityAt),
                ],
            ]);

            $this->createEvent(
                $plan,
                'opened',
                'Savings plan opened',
                sprintf('%s opened successfully with the first %.2f BDT contribution.', (string) $plan->plan_name, (float) $plan->monthly_amount_bdt),
                (float) $plan->monthly_amount_bdt,
                (float) $quote['opening_debit'],
                $activeCurrency,
                (string) $transaction->tx_ref,
                ['status' => 'active'],
                $startedAt,
            );

            return [
                'savings_plan' => $this->serializePlan($plan->fresh(['events']), $activeCurrency, true),
                'transaction' => $this->serializeTransaction($transaction),
                'summary' => $this->summary($user->fresh(), $activeCurrency),
                'wallet' => [
                    'new_balance' => round($this->walletFlow->displayBalance($wallet->fresh(), $activeCurrency), 2),
                    'currency' => $activeCurrency,
                ],
            ];
        });
    }

    public function duePreview(User $user, string $reference, ?string $displayCurrency = null): array
    {
        $this->processDuePlansForUser($user);

        $activeCurrency = $this->walletFlow->resolveCurrency($user, $displayCurrency);
        $plan = $this->findPlanForUser($user, $reference);
        $due = $this->dueState($plan, $activeCurrency, true);

        return [
            'savings_plan' => $this->serializePlan($plan->fresh(['events']), $activeCurrency, true),
            'due' => $due,
        ];
    }

    public function payDue(User $user, array $input): array
    {
        $hashedPin = (string) ($user->transaction_pin ?? '');
        $pin = trim((string) ($input['pin'] ?? ''));
        if ($hashedPin !== '' && ($pin === '' || ! Hash::check($pin, $hashedPin))) {
            throw ValidationException::withMessages([
                'pin' => ['Invalid transaction pin.'],
            ]);
        }

        $activeCurrency = $this->walletFlow->resolveCurrency($user, isset($input['currency']) ? (string) $input['currency'] : null);
        $plan = $this->findPlanForUser($user, (string) $input['reference']);
        $due = $this->dueState($plan, $activeCurrency, true);
        $wallet = $this->walletFlow->walletFor($user, $activeCurrency);
        $availableBalance = round($this->walletFlow->displayBalance($wallet, $activeCurrency), 2);
        if ($availableBalance + 0.00001 < (float) ($due['source_amount'] ?? 0)) {
            throw ValidationException::withMessages([
                'amount' => [
                    sprintf(
                        'Insufficient balance. You need %.2f %s to pay the due installment. Your available balance is %.2f %s.',
                        (float) ($due['source_amount'] ?? 0),
                        $activeCurrency,
                        $availableBalance,
                        $activeCurrency,
                    ),
                ],
            ]);
        }

        $transaction = null;
        $updatedPlan = null;

        DB::transaction(function () use ($plan, $user, $wallet, $activeCurrency, $input, &$transaction, &$updatedPlan): void {
            /** @var SavingsPlan $locked */
            $locked = SavingsPlan::query()->whereKey($plan->id)->lockForUpdate()->firstOrFail();
            $due = $this->dueState($locked, $activeCurrency, true);
            [$updatedPlan, $transaction] = $this->collectContribution(
                $locked,
                $user,
                $wallet,
                $activeCurrency,
                (array) $due,
                'savings_contribution',
                'NyZen DPS due installment',
                trim((string) ($input['note'] ?? '')) ?: null,
            );
        });

        if (! $updatedPlan instanceof SavingsPlan || ! $transaction instanceof Transaction) {
            throw ValidationException::withMessages([
                'reference' => ['Unable to process the due installment right now.'],
            ]);
        }

        return [
            'savings_plan' => $this->serializePlan($updatedPlan->fresh(['events']), $activeCurrency, true),
            'transaction' => $this->serializeTransaction($transaction),
            'summary' => $this->summary($user->fresh(), $activeCurrency),
            'wallet' => [
                'new_balance' => round($this->walletFlow->displayBalance($wallet->fresh(), $activeCurrency), 2),
                'currency' => $activeCurrency,
            ],
            'payment_mode' => 'due',
        ];
    }

    public function history(User $user, ?string $status = null, int $limit = 50, ?string $displayCurrency = null): array
    {
        $this->processDuePlansForUser($user);

        $activeCurrency = $this->walletFlow->resolveCurrency($user, $displayCurrency);
        $plans = $this->plansQuery($user, true)
            ->when($status !== null && trim($status) !== '', function ($query) use ($status): void {
                $normalized = strtolower(trim($status));
                if ($normalized !== 'all') {
                    $query->where('status', $normalized);
                }
            })
            ->orderByDesc('started_at')
            ->limit(max($limit, 1))
            ->get();

        $histories = $plans->map(function (SavingsPlan $plan) use ($activeCurrency): array {
            $serialized = $this->serializePlan($plan, $activeCurrency);
            $amountWallet = (float) ($serialized['monthly_amount_wallet'] ?? 0);
            $direction = in_array((string) ($serialized['status'] ?? ''), ['matured'], true) ? 'credit' : 'debit';
            $displayAmount = $direction === 'credit' ? $amountWallet : -$amountWallet;

            return [
                'id' => (string) ($serialized['reference'] ?? $plan->reference),
                'reference' => (string) ($serialized['reference'] ?? $plan->reference),
                'plan_id' => (string) ($serialized['reference'] ?? $plan->reference),
                'transaction_id' => (string) ($serialized['reference'] ?? $plan->reference),
                'plan_name' => (string) ($serialized['plan_name'] ?? $plan->plan_name),
                'partner_name' => (string) ($serialized['partner_name'] ?? $plan->partner_name),
                'account_number' => (string) ($serialized['account_number'] ?? $plan->account_number),
                'status' => (string) ($serialized['status'] ?? $plan->status),
                'status_text' => (string) ($serialized['status_text'] ?? $this->statusText((string) $plan->status)),
                'direction' => $direction,
                'amount' => $displayAmount,
                'net_amount' => abs($displayAmount),
                'currency' => $activeCurrency,
                'monthly_amount_bdt' => (float) ($serialized['monthly_amount_bdt'] ?? $plan->monthly_amount_bdt),
                'monthly_amount_wallet' => (float) ($serialized['monthly_amount_wallet'] ?? 0),
                'tenure_months' => (int) ($serialized['tenure_months'] ?? $plan->tenure_months),
                'installments_paid' => (int) ($serialized['installments_paid'] ?? $plan->installments_paid),
                'progress' => (float) ($serialized['progress'] ?? 0),
                'next_debit_at' => $serialized['next_debit_at'] ?? optional($plan->next_debit_at)->toIso8601String(),
                'maturity_at' => $serialized['maturity_at'] ?? optional($plan->maturity_at)->toIso8601String(),
                'created_at' => optional($plan->started_at ?? $plan->created_at)->toIso8601String(),
                'created_at_diff' => optional($plan->started_at ?? $plan->created_at)?->diffForHumans(),
                'meta' => [
                    'plan_id' => (string) ($serialized['reference'] ?? $plan->reference),
                    'partner_name' => (string) ($serialized['partner_name'] ?? $plan->partner_name),
                    'account_number' => (string) ($serialized['account_number'] ?? $plan->account_number),
                    'tenure_months' => (int) ($serialized['tenure_months'] ?? $plan->tenure_months),
                    'progress' => (float) ($serialized['progress'] ?? 0),
                    'next_debit' => $serialized['next_debit'] ?? null,
                    'next_debit_at' => $serialized['next_debit_at'] ?? null,
                    'maturity_date' => $serialized['maturity_at'] ?? null,
                    'auto_pay' => (bool) ($serialized['auto_pay'] ?? $plan->auto_pay),
                    'monthly_amount_bdt' => (float) ($serialized['monthly_amount_bdt'] ?? $plan->monthly_amount_bdt),
                    'monthly_amount_wallet' => (float) ($serialized['monthly_amount_wallet'] ?? 0),
                ],
            ];
        })->values()->all();

        return [
            'summary' => $this->summary($user, $activeCurrency),
            'savings_plans' => $plans
                ->map(fn (SavingsPlan $plan): array => $this->serializePlan($plan, $activeCurrency))
                ->values()
                ->all(),
            'histories' => $histories,
            'recent_activity' => $this->recentActivity($user, $activeCurrency, 20),
        ];
    }

    public function details(User $user, string $id, ?string $displayCurrency = null): array
    {
        $this->processDuePlansForUser($user);

        $activeCurrency = $this->walletFlow->resolveCurrency($user, $displayCurrency);
        $plan = $this->findPlanForUser($user, $id);

        return [
            'savings_plan' => $this->serializePlan($plan, $activeCurrency, true),
            'summary' => $this->summary($user, $activeCurrency),
        ];
    }

    /**
     * @return array{processed:int,paid:int,due:int,paused:int,matured:int,skipped:int}
     */
    public function processDuePlans(?Carbon $targetDate = null, int $limit = 250): array
    {
        $date = ($targetDate ?? now())->copy()->endOfDay();
        $plans = SavingsPlan::query()
            ->with('user')
            ->whereIn('status', ['active', 'payment_due', 'paused'])
            ->where(function ($query) use ($date): void {
                $query->whereNotNull('next_debit_at')
                    ->where('next_debit_at', '<=', $date)
                    ->orWhere(function ($builder): void {
                        $builder->whereIn('status', ['payment_due', 'paused'])
                            ->whereNotNull('last_missed_at');
                    });
            })
            ->orderBy('next_debit_at')
            ->limit(max($limit, 1))
            ->get();

        return $this->processCollection($plans, $date);
    }

    /**
     * @return array{processed:int,paid:int,due:int,paused:int,matured:int,skipped:int}
     */
    public function processDuePlansForUser(User $user, ?Carbon $targetDate = null): array
    {
        $date = ($targetDate ?? now())->copy()->endOfDay();
        $plans = SavingsPlan::query()
            ->with('user')
            ->where('user_id', $user->id)
            ->whereIn('status', ['active', 'payment_due', 'paused'])
            ->orderBy('next_debit_at')
            ->get();

        return $this->processCollection($plans, $date);
    }

    /**
     * @param  iterable<int, SavingsPlan>  $plans
     * @return array{processed:int,paid:int,due:int,paused:int,matured:int,skipped:int}
     */
    private function processCollection(iterable $plans, Carbon $date): array
    {
        $stats = [
            'processed' => 0,
            'paid' => 0,
            'due' => 0,
            'paused' => 0,
            'matured' => 0,
            'skipped' => 0,
        ];

        foreach ($plans as $plan) {
            $stats['processed']++;
            $bucket = $this->processSinglePlan($plan, $date);
            if (! array_key_exists($bucket, $stats)) {
                $bucket = 'skipped';
            }
            $stats[$bucket]++;
        }

        return $stats;
    }

    private function processSinglePlan(SavingsPlan $plan, Carbon $date): string
    {
        $status = strtolower(trim((string) $plan->status));
        if (in_array($status, ['matured'], true)) {
            return 'skipped';
        }

        return DB::transaction(function () use ($plan, $date): string {
            /** @var SavingsPlan|null $locked */
            $locked = SavingsPlan::query()
                ->with('user')
                ->whereKey($plan->id)
                ->lockForUpdate()
                ->first();

            if (! $locked instanceof SavingsPlan || ! $locked->user instanceof User) {
                return 'skipped';
            }

            if ((int) $locked->installments_paid >= (int) $locked->tenure_months) {
                if ($locked->status !== 'matured') {
                    $walletCurrency = $this->walletFlow->resolveCurrency($locked->user);
                    $wallet = $this->walletFlow->walletFor($locked->user, $walletCurrency);
                    $this->maturePlan($locked, $locked->user, $wallet, $walletCurrency, $date->copy());

                    return 'matured';
                }

                return 'skipped';
            }

            $dueAt = $locked->next_debit_at instanceof Carbon
                ? $locked->next_debit_at->copy()
                : ($locked->last_missed_at instanceof Carbon ? $locked->last_missed_at->copy() : null);

            if ($dueAt === null || $dueAt->greaterThan($date)) {
                return 'skipped';
            }

            $walletCurrency = $this->walletFlow->resolveCurrency($locked->user);
            $wallet = $this->walletFlow->walletFor($locked->user, $walletCurrency);
            $due = $this->dueState($locked, $walletCurrency, true);
            $availableBalance = round($this->walletFlow->displayBalance($wallet, $walletCurrency), 2);

            if ((bool) $locked->auto_pay && $availableBalance + 0.00001 >= (float) ($due['source_amount'] ?? 0)) {
                $previousStatus = strtolower(trim((string) $locked->status));
                $paidAt = $date->copy();
                $beforeInstallments = (int) $locked->installments_paid;
                [$updatedPlan] = $this->collectContribution(
                    $locked,
                    $locked->user,
                    $wallet,
                    $walletCurrency,
                    (array) $due,
                    'savings_contribution',
                    'NyZen DPS auto installment',
                    null,
                    $paidAt,
                );

                if ($previousStatus !== 'active') {
                    $this->notifications->notify(
                        $locked->user,
                        'Savings plan reactivated',
                        sprintf(
                            'Your %s plan is active again after a successful auto debit of %.2f BDT.',
                            (string) $locked->plan_name,
                            (float) $locked->monthly_amount_bdt,
                        ),
                        [
                            'category' => 'transactions',
                            'type' => 'savings_reactivated',
                            'reference' => $locked->reference,
                            'amount' => (float) $locked->monthly_amount_bdt,
                            'currency' => 'BDT',
                            'status' => 'active',
                        ],
                        [
                            'category' => 'transactions',
                            'type' => 'savings_reactivated',
                            'send_push' => true,
                            'send_email' => true,
                            'email_subject' => 'NyZen savings plan reactivated',
                        ],
                    );
                }

                if ($updatedPlan instanceof SavingsPlan && (int) $updatedPlan->installments_paid > $beforeInstallments && $updatedPlan->status === 'matured') {
                    return 'matured';
                }

                return 'paid';
            }

            $graceDays = max(1, (int) data_get($locked->meta, 'grace_days', 10));
            $graceExpires = $dueAt->copy()->addDays($graceDays)->endOfDay();
            $currentStatus = strtolower(trim((string) $locked->status));

            if ($currentStatus !== 'payment_due' && $date->lessThanOrEqualTo($graceExpires)) {
                $this->markPaymentDue($locked, $dueAt, $graceExpires);

                return 'due';
            }

            if ($date->greaterThan($graceExpires) && $currentStatus !== 'paused') {
                $this->markPaused($locked, $graceExpires);

                return 'paused';
            }

            return $currentStatus === 'paused' ? 'paused' : 'due';
        });
    }

    private function summary(User $user, string $activeCurrency): array
    {
        $plans = $this->plansQuery($user)->get();
        $activePlans = $plans->whereIn('status', ['active', 'payment_due', 'paused']);
        $nextDebit = $activePlans
            ->filter(fn (SavingsPlan $plan): bool => $plan->next_debit_at instanceof Carbon)
            ->sortBy(fn (SavingsPlan $plan): int => $plan->next_debit_at?->getTimestamp() ?? PHP_INT_MAX)
            ->first();

        $totalSavedBdt = round((float) $plans->sum('total_contributed_bdt'), 2);
        $expectedMaturityBdt = round((float) $plans->sum('estimated_maturity_bdt'), 2);
        $expectedProfitBdt = round((float) $plans->sum('expected_profit_bdt'), 2);
        $weightedRate = $totalSavedBdt > 0
            ? round(((float) $plans->sum(fn (SavingsPlan $plan) => (float) $plan->total_contributed_bdt * (float) $plan->annual_rate)) / $totalSavedBdt, 2)
            : round((float) $plans->avg('annual_rate'), 2);

        return [
            'active_count' => $activePlans->count(),
            'matured_count' => $plans->where('status', 'matured')->count(),
            'payment_due_count' => $plans->where('status', 'payment_due')->count(),
            'paused_count' => $plans->where('status', 'paused')->count(),
            'total_saved_bdt' => $totalSavedBdt,
            'total_saved_wallet' => $this->walletFlow->convertAmount($totalSavedBdt, 'BDT', $activeCurrency),
            'total_saved' => $this->walletFlow->convertAmount($totalSavedBdt, 'BDT', $activeCurrency),
            'expected_profit_bdt' => $expectedProfitBdt,
            'expected_profit_wallet' => $this->walletFlow->convertAmount($expectedProfitBdt, 'BDT', $activeCurrency),
            'estimated_maturity_bdt' => $expectedMaturityBdt,
            'estimated_maturity_wallet' => $this->walletFlow->convertAmount($expectedMaturityBdt, 'BDT', $activeCurrency),
            'expected_return' => $weightedRate,
            'wallet_currency' => $activeCurrency,
            'next_debit' => optional($nextDebit?->next_debit_at)->toIso8601String(),
            'next_debit_label' => optional($nextDebit?->next_debit_at)?->toDateString(),
        ];
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function recentActivity(User $user, string $activeCurrency, int $limit = 6): array
    {
        return SavingsPlanEvent::query()
            ->where('user_id', $user->id)
            ->orderByDesc('occurred_at')
            ->limit(max($limit, 1))
            ->get()
            ->map(fn (SavingsPlanEvent $event): array => $this->serializeEvent($event, $activeCurrency))
            ->values()
            ->all();
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>|null
     */
    private function resolvePartner(array $input): ?array
    {
        $matchers = collect([
            trim((string) ($input['partner_id'] ?? '')),
            trim((string) ($input['partner_code'] ?? '')),
            trim((string) ($input['partner_name'] ?? '')),
        ])->filter()->values();

        $partners = $this->partners(new User(['country_code' => 'BD']), 'BDT');
        if ($matchers->isEmpty()) {
            return $partners[0] ?? null;
        }

        foreach ($partners as $partner) {
            $partnerId = strtolower(trim((string) ($partner['id'] ?? '')));
            $partnerName = strtolower(trim((string) ($partner['name'] ?? '')));
            foreach ($matchers as $matcher) {
                $needle = strtolower(trim((string) $matcher));
                if ($needle !== '' && ($needle === $partnerId || $needle === $partnerName)) {
                    return $partner;
                }
            }
        }

        return null;
    }

    /**
     * @param  array<string, mixed>  $input
     * @param  array<string, mixed>  $partner
     */
    private function resolvePlanName(array $input, array $partner): string
    {
        $planName = trim((string) ($input['plan_name'] ?? ''));
        if ($planName !== '') {
            return $planName;
        }

        return sprintf('%s DPS %sM', (string) ($partner['name'] ?? 'NyZen'), (string) ($input['tenure_months'] ?? ''));
    }

    /**
     * @param  array<string, mixed>  $partner
     */
    private function assertPlanSelection(array $partner, float $monthlyAmountBdt, int $tenureMonths): void
    {
        $min = round((float) ($partner['min_amount_bdt'] ?? 0), 2);
        $max = round((float) ($partner['max_amount_bdt'] ?? 0), 2);
        if ($monthlyAmountBdt < $min || $monthlyAmountBdt > $max) {
            throw ValidationException::withMessages([
                'monthly_amount_bdt' => ["Monthly deposit must stay between {$min} BDT and {$max} BDT for this plan."],
            ]);
        }

        $supportedTenures = collect((array) ($partner['supported_tenures'] ?? []))
            ->map(fn ($value): int => (int) $value)
            ->filter(fn (int $value): bool => $value > 0)
            ->values()
            ->all();
        if ($supportedTenures !== [] && ! in_array($tenureMonths, $supportedTenures, true)) {
            throw ValidationException::withMessages([
                'tenure_months' => ['Selected tenure is not supported by this savings partner.'],
            ]);
        }
    }

    /**
     * @param  array<string, mixed>  $partner
     */
    private function resolveAnnualRate(array $partner, int $tenureMonths): float
    {
        $rates = collect((array) ($partner['rate_by_tenure'] ?? []))
            ->mapWithKeys(fn ($value, $key): array => [(string) $key => round((float) $value, 2)])
            ->all();

        if (isset($rates[(string) $tenureMonths])) {
            return (float) $rates[(string) $tenureMonths];
        }

        return $this->bestRate($rates);
    }

    private function calculateExpectedProfit(float $monthlyAmountBdt, float $annualRate, int $tenureMonths): float
    {
        if ($monthlyAmountBdt <= 0 || $annualRate <= 0 || $tenureMonths <= 0) {
            return 0.0;
        }

        $monthlyRate = $annualRate / 100 / 12;
        $profit = 0.0;
        for ($month = 0; $month < $tenureMonths; $month++) {
            $remainingMonths = $tenureMonths - $month;
            $profit += $monthlyAmountBdt * $monthlyRate * $remainingMonths;
        }

        return round($profit, 2);
    }

    /**
     * @return list<int>
     */
    private function allSupportedTenures(): array
    {
        return $this->catalog()
            ->flatMap(function (ServiceCatalogItem $item): array {
                $meta = is_array($item->meta) ? $item->meta : [];

                return array_map('intval', (array) ($meta['supported_tenures'] ?? []));
            })
            ->filter(fn ($value): bool => (int) $value > 0)
            ->map(fn ($value): int => (int) $value)
            ->unique()
            ->sort()
            ->values()
            ->all();
    }

    /**
     * @param  array<string, float|int>  $rates
     */
    private function bestRate(array $rates): float
    {
        if ($rates === []) {
            return 0.0;
        }

        return round((float) max(array_map('floatval', $rates)), 2);
    }

    private function findPlanForUser(User $user, string $id): SavingsPlan
    {
        $needle = trim($id);
        $accountNumberHash = $this->pii->identifierHash($needle);
        /** @var SavingsPlan|null $plan */
        $plan = $this->plansQuery($user, true)
            ->where(function ($query) use ($needle, $accountNumberHash): void {
                $query->where('reference', $needle)
                    ->orWhere('account_number', $needle);
                if ($accountNumberHash !== null) {
                    $query->orWhere('account_number_hash', $accountNumberHash);
                }
                if (ctype_digit($needle)) {
                    $query->orWhere('id', (int) $needle);
                }
            })
            ->first();

        if (! $plan instanceof SavingsPlan) {
            throw ValidationException::withMessages([
                'reference' => ['Savings plan not found.'],
            ]);
        }

        return $plan;
    }

    private function plansQuery(User $user, bool $withEvents = false)
    {
        $query = SavingsPlan::query()->where('user_id', $user->id);
        if ($withEvents) {
            $query->with(['events' => fn ($builder) => $builder->orderByDesc('occurred_at')]);
        }

        return $query;
    }

    private function catalog(): Collection
    {
        return ServiceCatalogItem::query()
            ->where('module', 'savings')
            ->where('category', 'partner')
            ->where('is_active', true)
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get();
    }

    private function serializePlan(SavingsPlan $plan, string $activeCurrency, bool $includeEvents = false): array
    {
        $status = strtolower((string) $plan->status);
        $due = $this->dueState($plan, $activeCurrency, false);
        $maskedAccountNumber = $this->maskAccountNumber((string) $plan->account_number);
        $accountNumberLast4 = $plan->account_number_last4 ?: (substr((string) $plan->account_number, -4) ?: null);
        $events = $includeEvents
            ? ($plan->relationLoaded('events')
                ? $plan->events
                : $plan->events()->orderByDesc('occurred_at')->limit(20)->get())
            : collect();

        return [
            'id' => $plan->id,
            'plan_id' => $plan->reference,
            'reference' => $plan->reference,
            'account_number' => $plan->account_number,
            'masked_account_number' => $maskedAccountNumber,
            'account_number_last4' => $accountNumberLast4,
            'partner_code' => $plan->partner_code,
            'partner_name' => $plan->partner_name,
            'plan_name' => $plan->plan_name,
            'badge' => $plan->badge,
            'country_code' => $plan->country_code,
            'status' => $status,
            'status_text' => $this->statusText($status),
            'monthly_amount_bdt' => round((float) $plan->monthly_amount_bdt, 2),
            'monthly_amount_wallet' => $this->walletFlow->convertAmount((float) $plan->monthly_amount_bdt, 'BDT', $activeCurrency),
            'wallet_currency' => $activeCurrency,
            'annual_rate' => round((float) $plan->annual_rate, 2),
            'tenure_months' => (int) $plan->tenure_months,
            'installments_paid' => (int) $plan->installments_paid,
            'installments_remaining' => max((int) $plan->tenure_months - (int) $plan->installments_paid, 0),
            'total_contributed_bdt' => round((float) $plan->total_contributed_bdt, 2),
            'total_contributed_wallet' => $this->walletFlow->convertAmount((float) $plan->total_contributed_bdt, 'BDT', $activeCurrency),
            'expected_profit_bdt' => round((float) $plan->expected_profit_bdt, 2),
            'expected_profit_wallet' => $this->walletFlow->convertAmount((float) $plan->expected_profit_bdt, 'BDT', $activeCurrency),
            'estimated_maturity_bdt' => round((float) $plan->estimated_maturity_bdt, 2),
            'estimated_maturity_wallet' => $this->walletFlow->convertAmount((float) $plan->estimated_maturity_bdt, 'BDT', $activeCurrency),
            'progress' => $plan->tenure_months > 0 ? round((int) $plan->installments_paid / (int) $plan->tenure_months, 4) : 0,
            'started_at' => optional($plan->started_at)?->toIso8601String(),
            'start_date' => optional($plan->started_at)?->toDateString(),
            'next_debit_at' => optional($plan->next_debit_at)?->toIso8601String(),
            'next_debit' => optional($plan->next_debit_at)?->toDateString(),
            'last_debit_at' => optional($plan->last_debit_at)?->toIso8601String(),
            'grace_expires_at' => optional($plan->grace_expires_at)?->toIso8601String(),
            'maturity_at' => optional($plan->maturity_at)?->toIso8601String(),
            'matured_at' => optional($plan->matured_at)?->toIso8601String(),
            'auto_pay' => (bool) $plan->auto_pay,
            'maturity_eta' => (string) data_get($plan->meta, 'maturity_eta', 'Payout on scheduled maturity date'),
            'timeline' => $this->timelineForPlan($plan),
            'due_state' => $due,
            'can_pay_due' => (bool) ($due['is_due'] ?? false),
            'events' => $includeEvents
                ? $events->map(fn (SavingsPlanEvent $event): array => $this->serializeEvent($event, $activeCurrency))->values()->all()
                : [],
            'last_event' => $includeEvents && $events->isNotEmpty()
                ? $this->serializeEvent($events->first(), $activeCurrency)
                : null,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function dueState(SavingsPlan $plan, string $activeCurrency, bool $strict): array
    {
        $status = strtolower(trim((string) $plan->status));
        $now = now();
        $dueAt = $plan->next_debit_at instanceof Carbon
            ? $plan->next_debit_at->copy()
            : ($plan->last_missed_at instanceof Carbon ? $plan->last_missed_at->copy() : null);
        $installmentNumber = min((int) $plan->installments_paid + 1, (int) $plan->tenure_months);
        $sourceAmount = round($this->walletFlow->convertAmount((float) $plan->monthly_amount_bdt, 'BDT', $activeCurrency), 2);
        $fxRate = round($this->walletFlow->convertAmount(1, $activeCurrency, 'BDT'), 4);

        $isDue = false;
        $reason = 'Next contribution will be collected on schedule.';
        if ((int) $plan->installments_paid >= (int) $plan->tenure_months || $status === 'matured') {
            $isDue = false;
            $reason = 'This savings plan has already completed all scheduled contributions.';
        } elseif (in_array($status, ['payment_due', 'paused'], true)) {
            $isDue = true;
            $reason = $status === 'paused'
                ? 'This plan is paused until the due installment is paid.'
                : 'A due installment is waiting for payment.';
        } elseif ($dueAt instanceof Carbon && $dueAt->lessThanOrEqualTo($now)) {
            $isDue = true;
            $reason = 'The current monthly installment is now due.';
        }

        if ($strict && ! $isDue) {
            throw ValidationException::withMessages([
                'reference' => [$reason],
            ]);
        }

        return [
            'is_due' => $isDue,
            'reason' => $reason,
            'installment_number' => $installmentNumber,
            'remaining_installments' => max((int) $plan->tenure_months - (int) $plan->installments_paid, 0),
            'amount_bdt' => round((float) $plan->monthly_amount_bdt, 2),
            'source_amount' => $sourceAmount,
            'source_currency' => $activeCurrency,
            'fx_rate' => $fxRate,
            'fx_label' => sprintf('1 %s = %.4f BDT', $activeCurrency, $fxRate),
            'due_at' => optional($dueAt)?->toIso8601String(),
            'grace_expires_at' => optional($plan->grace_expires_at)?->toIso8601String(),
            'status' => $status,
            'status_text' => $this->statusText($status),
        ];
    }

    /**
     * @param  array<string, mixed>  $due
     * @return array{0:SavingsPlan,1:Transaction}
     */
    private function collectContribution(
        SavingsPlan $plan,
        User $user,
        \App\Models\Wallet $wallet,
        string $activeCurrency,
        array $due,
        string $transactionType,
        string $description,
        ?string $note = null,
        ?Carbon $paidAt = null,
    ): array {
        $paidAt = ($paidAt ?? now())->copy();
        $installmentsPaid = (int) $plan->installments_paid + 1;
        $totalContributedBdt = round((float) $plan->total_contributed_bdt + (float) $plan->monthly_amount_bdt, 2);
        $nextDebitAt = $installmentsPaid >= (int) $plan->tenure_months
            ? null
            : (($plan->next_debit_at instanceof Carbon ? $plan->next_debit_at->copy() : $paidAt->copy())->addMonthNoOverflow());

        $timeline = $this->timelineSnapshot('active', $plan->started_at, $nextDebitAt, $plan->maturity_at);
        $transaction = $this->walletFlow->record(
            $user,
            $wallet,
            $transactionType,
            'debit',
            (float) ($due['source_amount'] ?? 0),
            0,
            -(float) ($due['source_amount'] ?? 0),
            $description,
            [
                'savings_reference' => $plan->reference,
                'account_number' => $plan->account_number,
                'partner_code' => $plan->partner_code,
                'partner_name' => $plan->partner_name,
                'plan_name' => $plan->plan_name,
                'installment_number' => $installmentsPaid,
                'monthly_amount_bdt' => (float) $plan->monthly_amount_bdt,
                'wallet_currency' => $activeCurrency,
                'source_amount' => (float) ($due['source_amount'] ?? 0),
                'total_contributed_bdt_after' => $totalContributedBdt,
                'tenure_months' => (int) $plan->tenure_months,
                'annual_rate' => (float) $plan->annual_rate,
                'fx_rate' => (float) ($due['fx_rate'] ?? 0),
                'fx_label' => (string) ($due['fx_label'] ?? ''),
                'note' => $note,
                'timeline' => $timeline,
            ],
            'success',
        );

        $plan->forceFill([
            'installments_paid' => $installmentsPaid,
            'total_contributed_bdt' => $totalContributedBdt,
            'status' => 'active',
            'next_debit_at' => $nextDebitAt,
            'last_debit_at' => $paidAt,
            'grace_expires_at' => null,
            'last_missed_at' => null,
            'meta' => array_merge((array) ($plan->meta ?? []), [
                'last_transaction_reference' => $transaction->tx_ref,
                'last_paid_at' => $paidAt->toIso8601String(),
                'timeline' => $timeline,
            ]),
        ])->save();

        $this->createEvent(
            $plan,
            'contribution_paid',
            'Savings contribution received',
            sprintf(
                'Installment %d of %d was collected successfully.',
                $installmentsPaid,
                (int) $plan->tenure_months,
            ),
            (float) $plan->monthly_amount_bdt,
            (float) ($due['source_amount'] ?? 0),
            $activeCurrency,
            (string) $transaction->tx_ref,
            ['status' => 'active', 'installment_number' => $installmentsPaid],
            $paidAt,
        );

        if ($installmentsPaid >= (int) $plan->tenure_months) {
            $this->maturePlan($plan, $user, $wallet, $activeCurrency, $paidAt->copy());
        }

        return [$plan->fresh(['events']), $transaction];
    }

    private function maturePlan(
        SavingsPlan $plan,
        User $user,
        \App\Models\Wallet $wallet,
        string $activeCurrency,
        ?Carbon $maturedAt = null,
    ): void {
        if (strtolower((string) $plan->status) === 'matured') {
            return;
        }

        $maturedAt = ($maturedAt ?? now())->copy();
        $walletAmount = round($this->walletFlow->convertAmount((float) $plan->estimated_maturity_bdt, 'BDT', $activeCurrency), 2);
        $timeline = $this->timelineSnapshot('matured', $plan->started_at, null, $maturedAt, $maturedAt);

        $transaction = $this->walletFlow->record(
            $user,
            $wallet,
            'savings_maturity',
            'credit',
            $walletAmount,
            0,
            $walletAmount,
            'NyZen DPS maturity payout',
            [
                'savings_reference' => $plan->reference,
                'account_number' => $plan->account_number,
                'partner_code' => $plan->partner_code,
                'partner_name' => $plan->partner_name,
                'plan_name' => $plan->plan_name,
                'payout_amount_bdt' => (float) $plan->estimated_maturity_bdt,
                'payout_amount_wallet' => $walletAmount,
                'payout_currency' => $activeCurrency,
                'principal_bdt' => (float) $plan->total_contributed_bdt,
                'profit_bdt' => (float) $plan->expected_profit_bdt,
                'timeline' => $timeline,
            ],
            'success',
        );

        $plan->forceFill([
            'status' => 'matured',
            'next_debit_at' => null,
            'grace_expires_at' => null,
            'matured_at' => $maturedAt,
            'meta' => array_merge((array) ($plan->meta ?? []), [
                'maturity_transaction_reference' => $transaction->tx_ref,
                'timeline' => $timeline,
            ]),
        ])->save();

        $this->createEvent(
            $plan,
            'matured',
            'Savings plan matured',
            sprintf(
                '%s matured and %.2f %s was credited to your wallet.',
                $plan->plan_name,
                $walletAmount,
                strtoupper($activeCurrency),
            ),
            (float) $plan->estimated_maturity_bdt,
            $walletAmount,
            $activeCurrency,
            (string) $transaction->tx_ref,
            ['status' => 'matured'],
            $maturedAt,
        );
    }

    private function markPaymentDue(SavingsPlan $plan, Carbon $dueAt, Carbon $graceExpiresAt): void
    {
        $timeline = $this->timelineSnapshot('payment_due', $plan->started_at, $dueAt, $plan->maturity_at);
        $plan->forceFill([
            'status' => 'payment_due',
            'grace_expires_at' => $graceExpiresAt,
            'last_missed_at' => $dueAt,
            'meta' => array_merge((array) ($plan->meta ?? []), [
                'timeline' => $timeline,
            ]),
        ])->save();

        $this->createEvent(
            $plan,
            'payment_due',
            'Savings installment due',
            sprintf('A scheduled installment for %s is now due. Please fund your wallet before %s.', $plan->plan_name, $graceExpiresAt->toDateString()),
            (float) $plan->monthly_amount_bdt,
            null,
            null,
            null,
            ['status' => 'payment_due'],
            $dueAt,
        );

        if ($plan->user instanceof User) {
            $this->notifications->notify(
                $plan->user,
                'Savings installment due',
                sprintf('Your %s plan has a due installment of %.2f BDT. Add funds before %s to keep the plan active.', $plan->plan_name, (float) $plan->monthly_amount_bdt, $graceExpiresAt->toDateString()),
                [
                    'category' => 'transactions',
                    'type' => 'savings_payment_due',
                    'reference' => $plan->reference,
                    'amount' => (float) $plan->monthly_amount_bdt,
                    'currency' => 'BDT',
                    'status' => 'payment_due',
                ],
                [
                    'category' => 'transactions',
                    'type' => 'savings_payment_due',
                    'send_push' => true,
                    'send_email' => true,
                    'email_subject' => 'NyZen savings installment due',
                ],
            );
        }
    }

    private function markPaused(SavingsPlan $plan, Carbon $pausedAt): void
    {
        $timeline = $this->timelineSnapshot('paused', $plan->started_at, $plan->last_missed_at, $plan->maturity_at);
        $plan->forceFill([
            'status' => 'paused',
            'meta' => array_merge((array) ($plan->meta ?? []), [
                'timeline' => $timeline,
            ]),
        ])->save();

        $this->createEvent(
            $plan,
            'paused',
            'Savings plan paused',
            sprintf('Your %s plan is paused until the missed installment is paid.', $plan->plan_name),
            (float) $plan->monthly_amount_bdt,
            null,
            null,
            null,
            ['status' => 'paused'],
            $pausedAt,
        );

        if ($plan->user instanceof User) {
            $this->notifications->notify(
                $plan->user,
                'Savings plan paused',
                sprintf('Your %s plan is paused because the due installment was not received within the grace period.', $plan->plan_name),
                [
                    'category' => 'transactions',
                    'type' => 'savings_paused',
                    'reference' => $plan->reference,
                    'amount' => (float) $plan->monthly_amount_bdt,
                    'currency' => 'BDT',
                    'status' => 'paused',
                ],
                [
                    'category' => 'transactions',
                    'type' => 'savings_paused',
                    'send_push' => true,
                    'send_email' => true,
                    'email_subject' => 'NyZen savings plan paused',
                ],
            );
        }
    }

    /**
     * @param  array<string, mixed>|null  $meta
     */
    private function createEvent(
        SavingsPlan $plan,
        string $eventType,
        string $title,
        string $description,
        ?float $amountBdt = null,
        ?float $walletAmount = null,
        ?string $walletCurrency = null,
        ?string $relatedReference = null,
        ?array $meta = null,
        ?Carbon $occurredAt = null,
    ): SavingsPlanEvent {
        return SavingsPlanEvent::query()->create([
            'savings_plan_id' => $plan->id,
            'user_id' => $plan->user_id,
            'event_type' => $eventType,
            'title' => $title,
            'description' => $description,
            'amount_bdt' => $amountBdt,
            'wallet_amount' => $walletAmount,
            'wallet_currency' => $walletCurrency,
            'related_reference' => $relatedReference,
            'occurred_at' => $occurredAt ?? now(),
            'meta' => $meta,
        ]);
    }

    private function serializeEvent(SavingsPlanEvent $event, string $activeCurrency): array
    {
        $walletCurrency = strtoupper((string) ($event->wallet_currency ?: $activeCurrency));
        $walletAmount = $event->wallet_amount !== null
            ? round((float) $event->wallet_amount, 2)
            : ($event->amount_bdt !== null
                ? round($this->walletFlow->convertAmount((float) $event->amount_bdt, 'BDT', $activeCurrency), 2)
                : null);

        return [
            'id' => $event->id,
            'event_type' => $event->event_type,
            'title' => $event->title,
            'description' => $event->description,
            'amount_bdt' => $event->amount_bdt !== null ? round((float) $event->amount_bdt, 2) : null,
            'wallet_amount' => $walletAmount,
            'wallet_currency' => $walletAmount !== null ? $activeCurrency : $walletCurrency,
            'related_reference' => $event->related_reference,
            'occurred_at' => optional($event->occurred_at)->toIso8601String(),
            'occurred_at_diff' => optional($event->occurred_at)?->diffForHumans(),
            'meta' => is_array($event->meta) ? $event->meta : [],
        ];
    }

    private function maskAccountNumber(string $accountNumber): string
    {
        $trimmed = trim($accountNumber);
        if ($trimmed === '') {
            return '-';
        }

        if (mb_strlen($trimmed) <= 4) {
            return $trimmed;
        }

        return str_repeat('*', max(mb_strlen($trimmed) - 4, 0)).mb_substr($trimmed, -4);
    }

    private function serializeTransaction(Transaction $transaction): array
    {
        return [
            'id' => $transaction->id,
            'tx_ref' => $transaction->tx_ref,
            'reference' => $transaction->tx_ref,
            'type' => $transaction->type,
            'direction' => $transaction->direction,
            'amount' => round((float) $transaction->amount, 2),
            'fee' => round((float) $transaction->fee, 2),
            'net_amount' => round((float) $transaction->net_amount, 2),
            'currency' => strtoupper((string) $transaction->currency),
            'status' => strtolower((string) $transaction->status),
            'status_text' => ucfirst(strtolower((string) $transaction->status)),
            'description' => $transaction->description,
            'created_at' => optional($transaction->created_at)->toIso8601String(),
            'meta' => is_array($transaction->meta) ? $transaction->meta : [],
        ];
    }

    private function statusText(string $status): string
    {
        return match (strtolower(trim($status))) {
            'active' => 'Active',
            'payment_due' => 'Payment Due',
            'paused' => 'Paused',
            'matured' => 'Matured',
            default => ucfirst(strtolower(trim($status))),
        };
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function timelineForPlan(SavingsPlan $plan): array
    {
        $metaTimeline = data_get($plan->meta, 'timeline');
        if (is_array($metaTimeline) && $metaTimeline !== []) {
            return $metaTimeline;
        }

        return $this->timelineSnapshot(
            strtolower((string) $plan->status),
            $plan->started_at,
            $plan->next_debit_at ?? $plan->last_missed_at,
            $plan->maturity_at ?? $plan->matured_at,
            $plan->matured_at,
        );
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function timelineSnapshot(
        string $status,
        ?Carbon $openedAt,
        ?Carbon $nextDebitAt,
        ?Carbon $maturityAt,
        ?Carbon $completedAt = null,
    ): array {
        $normalized = strtolower(trim($status));

        return [
            [
                'code' => 'opened',
                'label' => 'Opened',
                'description' => 'Your DPS savings plan was opened successfully.',
                'at' => $openedAt?->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'contribution',
                'label' => $normalized === 'payment_due' || $normalized === 'paused' ? 'Contribution Due' : 'On Schedule',
                'description' => $normalized === 'payment_due' || $normalized === 'paused'
                    ? 'A monthly contribution is waiting for payment.'
                    : 'The next monthly contribution is scheduled automatically.',
                'at' => $nextDebitAt?->toIso8601String(),
                'state' => in_array($normalized, ['active'], true) ? 'active' : (in_array($normalized, ['payment_due', 'paused', 'matured'], true) ? 'done' : 'todo'),
            ],
            [
                'code' => 'grace',
                'label' => $normalized === 'paused' ? 'Paused' : 'Protected',
                'description' => $normalized === 'paused'
                    ? 'The plan is paused until the due installment is settled.'
                    : 'The plan remains protected while contributions stay current.',
                'at' => in_array($normalized, ['payment_due', 'paused'], true) ? $nextDebitAt?->toIso8601String() : null,
                'state' => $normalized === 'paused' ? 'failed' : (in_array($normalized, ['payment_due'], true) ? 'active' : 'todo'),
            ],
            [
                'code' => 'maturity',
                'label' => 'Maturity',
                'description' => 'The final maturity payout will be released to your wallet.',
                'at' => ($completedAt ?? $maturityAt)?->toIso8601String(),
                'state' => $normalized === 'matured' ? 'done' : 'todo',
            ],
        ];
    }

    private function generatePlanReference(): string
    {
        for ($attempt = 0; $attempt < 10; $attempt++) {
            $reference = 'SAV'.Str::upper(Str::random(9));
            if (! SavingsPlan::query()->where('reference', $reference)->exists()) {
                return $reference;
            }
        }

        throw ValidationException::withMessages([
            'reference' => ['Unable to generate a unique savings reference.'],
        ]);
    }

    private function generateAccountNumber(): string
    {
        for ($attempt = 0; $attempt < 10; $attempt++) {
            $accountNumber = 'DPS-'.random_int(10000000, 99999999);
            $accountNumberHash = $this->pii->identifierHash($accountNumber);
            if (! SavingsPlan::query()
                ->where(function ($query) use ($accountNumber, $accountNumberHash): void {
                    $query->where('account_number', $accountNumber);
                    if ($accountNumberHash !== null) {
                        $query->orWhere('account_number_hash', $accountNumberHash);
                    }
                })
                ->exists()) {
                return $accountNumber;
            }
        }

        throw ValidationException::withMessages([
            'account_number' => ['Unable to generate a unique DPS account number.'],
        ]);
    }
}
