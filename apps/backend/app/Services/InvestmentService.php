<?php

namespace App\Services;

use App\Models\InvestmentPosition;
use App\Models\InvestmentPositionEvent;
use App\Models\KycSubmission;
use App\Models\ServiceCatalogItem;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class InvestmentService
{
    public function __construct(
        private readonly WalletFlowService $walletFlow,
    ) {}

    public function dashboard(User $user, ?string $displayCurrency = null): array
    {
        $this->processDuePositionsForUser($user);

        $activeCurrency = $this->walletFlow->resolveCurrency($user, $displayCurrency);
        $eligibility = $this->eligibility($user, $activeCurrency);
        $positions = $this->positionsQuery($user)
            ->orderByDesc('started_at')
            ->limit(6)
            ->get();

        return [
            'eligibility' => $eligibility,
            'summary' => $this->summary($user, $activeCurrency),
            'products' => $this->products($user, $activeCurrency),
            'active_investments' => $positions
                ->filter(fn (InvestmentPosition $position): bool => in_array((string) $position->status, ['active', 'matured'], true))
                ->map(fn (InvestmentPosition $position): array => $this->serializePosition($position, $activeCurrency))
                ->values()
                ->all(),
            'recent_activity' => $this->recentActivity($user, $activeCurrency, 5),
        ];
    }

    public function overview(User $user, ?string $displayCurrency = null): array
    {
        $this->processDuePositionsForUser($user);
        $activeCurrency = $this->walletFlow->resolveCurrency($user, $displayCurrency);
        $positions = $this->positionsQuery($user)
            ->orderByDesc('started_at')
            ->get();

        return [
            'summary' => $this->summary($user, $activeCurrency),
            'holdings' => $positions->map(fn (InvestmentPosition $position): array => $this->serializePosition($position, $activeCurrency))->values()->all(),
            'recent_activity' => $this->recentActivity($user, $activeCurrency, 8),
        ];
    }

    public function preview(User $user, array $input, ?string $displayCurrency = null): array
    {
        $activeCurrency = $this->walletFlow->resolveCurrency($user, $displayCurrency);
        $eligibility = $this->eligibility($user, $activeCurrency);
        if (! (bool) ($eligibility['eligible'] ?? false)) {
            throw ValidationException::withMessages([
                'product_id' => [(string) ($eligibility['reason'] ?? 'Investment is not available for this account.')],
            ]);
        }

        $product = $this->findProductById((string) ($input['product_id'] ?? ''), $user, $activeCurrency);
        if ($product === null) {
            throw ValidationException::withMessages([
                'product_id' => ['Selected investment product is unavailable.'],
            ]);
        }

        $principalBdt = round((float) ($input['principal_bdt'] ?? 0), 2);
        $minAmount = round((float) ($product['min_amount_bdt'] ?? 0), 2);
        $maxAmount = round((float) ($product['max_amount_bdt'] ?? 0), 2);
        if ($principalBdt < $minAmount || $principalBdt > $maxAmount) {
            throw ValidationException::withMessages([
                'principal_bdt' => ["Investment amount must stay between {$minAmount} BDT and {$maxAmount} BDT for this product."],
            ]);
        }

        $wallet = $this->walletFlow->walletFor($user, $activeCurrency);
        $availableBalance = round($this->walletFlow->displayBalance($wallet, $activeCurrency), 2);
        $sourceAmount = round($this->walletFlow->convertAmount($principalBdt, 'BDT', $activeCurrency), 2);
        $fxRateToBdt = round($this->walletFlow->convertAmount(1, $activeCurrency, 'BDT'), 4);
        $platformFeePercent = round((float) ($product['platform_fee_percent'] ?? 0), 4);
        $platformFeeBdt = round(max(25, $principalBdt * ($platformFeePercent / 100)), 2);
        $platformFeeSource = round($this->walletFlow->convertAmount($platformFeeBdt, 'BDT', $activeCurrency), 2);
        $totalDebit = round($sourceAmount + $platformFeeSource, 2);
        $expectedApy = round((float) ($product['expected_apy'] ?? 0), 2);
        $tenureMonths = (int) ($product['tenure_months'] ?? 0);
        $expectedProfitBdt = round($principalBdt * ($expectedApy / 100) * ($tenureMonths / 12), 2);
        $estimatedTotalValueBdt = round($principalBdt + $expectedProfitBdt, 2);
        $monthlyProfitBdt = $tenureMonths > 0 ? round($expectedProfitBdt / $tenureMonths, 2) : 0;
        $startedAt = now();
        $maturityAt = $startedAt->copy()->addMonthsNoOverflow(max(1, $tenureMonths));
        $nextPayoutAt = ($product['payout_frequency'] ?? 'maturity') === 'monthly'
            ? $startedAt->copy()->addMonthNoOverflow()
            : null;

        return [
            'product' => $product,
            'eligibility' => $eligibility,
            'quote' => [
                'principal_bdt' => $principalBdt,
                'principal_currency' => 'BDT',
                'source_currency' => $activeCurrency,
                'source_amount' => $sourceAmount,
                'available_balance' => $availableBalance,
                'platform_fee_bdt' => $platformFeeBdt,
                'platform_fee_source' => $platformFeeSource,
                'platform_fee_percent' => $platformFeePercent,
                'total_debit' => $totalDebit,
                'fx_rate' => $fxRateToBdt,
                'fx_label' => sprintf('1 %s = %.4f BDT', $activeCurrency, $fxRateToBdt),
                'expected_apy' => $expectedApy,
                'tenure_months' => $tenureMonths,
                'expected_profit_bdt' => $expectedProfitBdt,
                'estimated_total_value_bdt' => $estimatedTotalValueBdt,
                'payout_frequency' => (string) ($product['payout_frequency'] ?? 'maturity'),
                'payout_frequency_label' => $this->payoutFrequencyLabel((string) ($product['payout_frequency'] ?? 'maturity')),
                'monthly_profit_bdt' => $monthlyProfitBdt,
                'started_at' => $startedAt->toIso8601String(),
                'next_payout_at' => $nextPayoutAt?->toIso8601String(),
                'maturity_at' => $maturityAt->toIso8601String(),
            ],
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
        $quote = $preview['quote'];
        $product = $preview['product'];
        $wallet = $this->walletFlow->walletFor($user, $activeCurrency);
        $startedAt = Carbon::parse((string) $quote['started_at']);
        $timeline = $this->timeline('active', $startedAt->toIso8601String(), (string) $quote['maturity_at'], $quote['next_payout_at'] ?? null);

        return DB::transaction(function () use ($user, $wallet, $input, $quote, $product, $startedAt, $timeline, $activeCurrency): array {
            $tx = $this->walletFlow->record(
                $user,
                $wallet,
                'investment',
                'debit',
                (float) $quote['source_amount'],
                (float) $quote['platform_fee_source'],
                -(float) $quote['total_debit'],
                'NyZen investment subscription',
                [
                    'product_code' => $product['id'],
                    'offer_label' => $product['title'],
                    'note' => $input['note'] ?? null,
                    'subtitle' => $product['subtitle'],
                    'country_code' => (string) ($user->country_code ?: 'GLOBAL'),
                    'processing_model' => 'instant_activation',
                    'investment_status' => 'active',
                    'principal_bdt' => (float) $quote['principal_bdt'],
                    'principal_currency' => 'BDT',
                    'wallet_debit_amount' => (float) $quote['source_amount'],
                    'wallet_debit_currency' => (string) $quote['source_currency'],
                    'wallet_fee_amount' => (float) $quote['platform_fee_source'],
                    'wallet_total_debit_amount' => (float) $quote['total_debit'],
                    'expected_apy' => (float) $quote['expected_apy'],
                    'expected_profit_bdt' => (float) $quote['expected_profit_bdt'],
                    'estimated_total_value_bdt' => (float) $quote['estimated_total_value_bdt'],
                    'payout_frequency' => (string) $quote['payout_frequency'],
                    'payout_frequency_label' => (string) $quote['payout_frequency_label'],
                    'monthly_profit_bdt' => (float) $quote['monthly_profit_bdt'],
                    'tenure_months' => (int) $quote['tenure_months'],
                    'allow_early_exit' => (bool) ($product['allow_early_exit'] ?? true),
                    'cooling_off_hours' => max(1, (int) ($product['cooling_off_hours'] ?? 24)),
                    'minimum_holding_days' => max(1, (int) ($product['minimum_holding_days'] ?? 7)),
                    'early_exit_fee_percent' => round((float) ($product['early_exit_fee_percent'] ?? 1.25), 4),
                    'early_exit_min_fee_bdt' => round((float) ($product['early_exit_min_fee_bdt'] ?? 100), 2),
                    'started_at' => (string) $quote['started_at'],
                    'next_payout_at' => $quote['next_payout_at'],
                    'maturity_at' => (string) $quote['maturity_at'],
                    'fx_rate' => (float) $quote['fx_rate'],
                    'fx_label' => (string) $quote['fx_label'],
                    'timeline' => $timeline,
                ],
                'active',
            );

            $position = InvestmentPosition::create([
                'user_id' => $user->id,
                'reference' => (string) $tx->tx_ref,
                'product_code' => (string) $product['id'],
                'title' => (string) $product['title'],
                'subtitle' => (string) ($product['subtitle'] ?? ''),
                'badge' => (string) ($product['badge'] ?? ''),
                'risk_level' => (string) ($product['risk_level'] ?? 'balanced'),
                'country_code' => (string) ($user->country_code ?: 'GLOBAL'),
                'principal_bdt' => (float) $quote['principal_bdt'],
                'principal_currency' => 'BDT',
                'wallet_debit_amount' => (float) $quote['source_amount'],
                'wallet_debit_currency' => (string) $quote['source_currency'],
                'wallet_fee_amount' => (float) $quote['platform_fee_source'],
                'wallet_total_debit_amount' => (float) $quote['total_debit'],
                'fx_rate_to_bdt' => (float) $quote['fx_rate'],
                'expected_apy' => (float) $quote['expected_apy'],
                'tenure_months' => (int) $quote['tenure_months'],
                'payout_frequency' => (string) $quote['payout_frequency'],
                'status' => 'active',
                'started_at' => $startedAt,
                'next_payout_at' => $quote['next_payout_at'] ? Carbon::parse((string) $quote['next_payout_at']) : null,
                'maturity_at' => Carbon::parse((string) $quote['maturity_at']),
                'total_profit_paid_bdt' => 0,
                'estimated_profit_bdt' => (float) $quote['expected_profit_bdt'],
                'estimated_total_value_bdt' => (float) $quote['estimated_total_value_bdt'],
                'meta' => [
                    'note' => $input['note'] ?? null,
                    'description' => $product['description'] ?? null,
                    'capital_protection' => $product['capital_protection'] ?? null,
                    'cooling_off_hours' => max(1, (int) ($product['cooling_off_hours'] ?? 24)),
                    'timeline' => $timeline,
                    'created_transaction_id' => $tx->id,
                    'created_transaction_reference' => $tx->tx_ref,
                ],
            ]);

            $this->createEvent(
                $position,
                'subscribed',
                'Investment activated',
                sprintf('%s was activated with %.2f BDT.', (string) $position->title, (float) $position->principal_bdt),
                (float) $position->principal_bdt,
                (float) $position->wallet_total_debit_amount,
                (string) $position->wallet_debit_currency,
                (string) $tx->tx_ref,
                ['status' => 'active'],
                $startedAt,
            );

            return [
                'investment' => $this->serializePosition($position->fresh(['events']), $activeCurrency, true),
                'transaction' => $this->serializeTransaction($tx),
                'summary' => $this->summary($user->fresh(), $activeCurrency),
                'wallet' => [
                    'new_balance' => $this->walletFlow->displayBalance($wallet->fresh(), $activeCurrency),
                    'currency' => $activeCurrency,
                ],
            ];
        });
    }

    public function details(User $user, string $id, ?string $displayCurrency = null): array
    {
        $this->processDuePositionsForUser($user);
        $activeCurrency = $this->walletFlow->resolveCurrency($user, $displayCurrency);
        $position = $this->findPositionForUser($user, $id);

        return [
            'investment' => $this->serializePosition($position, $activeCurrency, true),
            'summary' => $this->summary($user, $activeCurrency),
        ];
    }

    public function redeemPreview(User $user, string $id, ?string $displayCurrency = null): array
    {
        $this->processDuePositionsForUser($user);
        $activeCurrency = $this->walletFlow->resolveCurrency($user, $displayCurrency);
        $position = $this->findPositionForUser($user, $id);

        return [
            'investment' => $this->serializePosition($position, $activeCurrency, true),
            'redemption' => $this->redemptionState($position, $activeCurrency),
            'summary' => $this->summary($user, $activeCurrency),
        ];
    }

    public function cancelPreview(User $user, string $id, ?string $displayCurrency = null): array
    {
        $this->processDuePositionsForUser($user);
        $activeCurrency = $this->walletFlow->resolveCurrency($user, $displayCurrency);
        $position = $this->findPositionForUser($user, $id);

        return [
            'investment' => $this->serializePosition($position, $activeCurrency, true),
            'cancellation' => $this->cancellationState($position, $activeCurrency),
            'summary' => $this->summary($user, $activeCurrency),
        ];
    }

    public function redeem(User $user, array $input): array
    {
        $hashedPin = (string) ($user->transaction_pin ?? '');
        $pin = trim((string) ($input['pin'] ?? ''));
        if ($hashedPin !== '' && ($pin === '' || ! Hash::check($pin, $hashedPin))) {
            throw ValidationException::withMessages([
                'pin' => ['Invalid transaction pin.'],
            ]);
        }

        $activeCurrency = $this->walletFlow->resolveCurrency($user, isset($input['currency']) ? (string) $input['currency'] : null);
        $this->processDuePositionsForUser($user);
        $position = $this->findPositionForUser($user, (string) ($input['reference'] ?? ''));

        return DB::transaction(function () use ($user, $position, $input, $activeCurrency): array {
            /** @var InvestmentPosition $locked */
            $locked = InvestmentPosition::query()
                ->where('user_id', $user->id)
                ->whereKey($position->id)
                ->lockForUpdate()
                ->firstOrFail();

            $preview = $this->redemptionState($locked, $activeCurrency, true);
            $wallet = $this->walletFlow->walletFor($user, $activeCurrency);
            $redeemedAt = now();
            $timeline = $this->timeline(
                'redeemed',
                optional($locked->started_at)?->toIso8601String(),
                optional($locked->maturity_at)?->toIso8601String(),
                null,
                $redeemedAt->toIso8601String(),
            );

            $tx = $this->walletFlow->record(
                $user,
                $wallet,
                'investment_exit',
                'credit',
                (float) $preview['wallet_credit_amount'],
                0,
                (float) $preview['wallet_credit_amount'],
                'Investment early exit credited',
                [
                    'parent_investment_reference' => $locked->reference,
                    'product_code' => $locked->product_code,
                    'offer_label' => $locked->title,
                    'principal_bdt' => (float) $locked->principal_bdt,
                    'payout_currency' => $activeCurrency,
                    'payout_amount' => (float) $preview['wallet_credit_amount'],
                    'recipient_gets' => (float) $preview['wallet_credit_amount'],
                    'exit_fee_bdt' => (float) $preview['exit_fee_bdt'],
                    'exit_fee_wallet_amount' => (float) $preview['exit_fee_wallet_amount'],
                    'forfeited_profit_bdt' => (float) $preview['forfeited_profit_bdt'],
                    'credited_principal_bdt' => (float) $preview['net_payout_bdt'],
                    'fx_rate' => (float) $preview['fx_rate'],
                    'fx_label' => (string) $preview['fx_label'],
                    'timeline' => $timeline,
                    'note' => $input['note'] ?? null,
                ],
                'success',
            );

            $locked->update([
                'status' => 'redeemed',
                'next_payout_at' => null,
                'meta' => array_merge((array) ($locked->meta ?? []), [
                    'redeemed_at' => $redeemedAt->toIso8601String(),
                    'redeemed_transaction_reference' => $tx->tx_ref,
                    'redeemed_note' => $input['note'] ?? null,
                    'exit_fee_bdt' => (float) $preview['exit_fee_bdt'],
                    'exit_fee_wallet_amount' => (float) $preview['exit_fee_wallet_amount'],
                    'forfeited_profit_bdt' => (float) $preview['forfeited_profit_bdt'],
                    'redeemed_wallet_credit_amount' => (float) $preview['wallet_credit_amount'],
                    'redeemed_wallet_credit_currency' => $activeCurrency,
                    'redeemed_principal_credit_bdt' => (float) $preview['net_payout_bdt'],
                    'timeline' => $timeline,
                ]),
            ]);

            $this->createEvent(
                $locked,
                'early_exit',
                'Investment closed early',
                sprintf(
                    '%s was closed early and %.2f %s was credited back to your wallet.',
                    (string) $locked->title,
                    (float) $preview['wallet_credit_amount'],
                    strtoupper($activeCurrency),
                ),
                (float) $preview['net_payout_bdt'],
                (float) $preview['wallet_credit_amount'],
                $activeCurrency,
                (string) $tx->tx_ref,
                [
                    'status' => 'redeemed',
                    'exit_fee_bdt' => (float) $preview['exit_fee_bdt'],
                    'forfeited_profit_bdt' => (float) $preview['forfeited_profit_bdt'],
                ],
                $redeemedAt,
            );

            return [
                'investment' => $this->serializePosition($locked->fresh(['events']), $activeCurrency, true),
                'redemption' => $preview,
                'transaction' => $this->serializeTransaction($tx),
                'summary' => $this->summary($user->fresh(), $activeCurrency),
                'wallet' => [
                    'new_balance' => $this->walletFlow->displayBalance($wallet->fresh(), $activeCurrency),
                    'currency' => $activeCurrency,
                ],
            ];
        });
    }

    public function cancel(User $user, array $input): array
    {
        $hashedPin = (string) ($user->transaction_pin ?? '');
        $pin = trim((string) ($input['pin'] ?? ''));
        if ($hashedPin !== '' && ($pin === '' || ! Hash::check($pin, $hashedPin))) {
            throw ValidationException::withMessages([
                'pin' => ['Invalid transaction pin.'],
            ]);
        }

        $activeCurrency = $this->walletFlow->resolveCurrency($user, isset($input['currency']) ? (string) $input['currency'] : null);
        $this->processDuePositionsForUser($user);
        $position = $this->findPositionForUser($user, (string) ($input['reference'] ?? ''));

        return DB::transaction(function () use ($user, $position, $input, $activeCurrency): array {
            /** @var InvestmentPosition $locked */
            $locked = InvestmentPosition::query()
                ->where('user_id', $user->id)
                ->whereKey($position->id)
                ->lockForUpdate()
                ->firstOrFail();

            $preview = $this->cancellationState($locked, $activeCurrency, true);
            $refundCurrency = (string) ($preview['refund_original_currency'] ?? $locked->wallet_debit_currency ?? $activeCurrency);
            $refundAmount = round((float) ($preview['refund_original_amount'] ?? $locked->wallet_total_debit_amount), 2);
            $wallet = $this->walletFlow->walletFor($user, $refundCurrency);
            $cancelledAt = now();
            $timeline = $this->timeline(
                'cancelled',
                optional($locked->started_at)?->toIso8601String(),
                optional($locked->maturity_at)?->toIso8601String(),
                optional($locked->next_payout_at)?->toIso8601String(),
                null,
                $cancelledAt->toIso8601String(),
            );

            $tx = $this->walletFlow->record(
                $user,
                $wallet,
                'investment_cancel',
                'credit',
                $refundAmount,
                0,
                $refundAmount,
                'Investment cooling-off refund credited',
                [
                    'parent_investment_reference' => $locked->reference,
                    'product_code' => $locked->product_code,
                    'offer_label' => $locked->title,
                    'refund_original_amount' => $refundAmount,
                    'refund_original_currency' => $refundCurrency,
                    'refund_display_amount' => (float) ($preview['refund_display_amount'] ?? 0),
                    'refund_display_currency' => (string) ($preview['refund_display_currency'] ?? $activeCurrency),
                    'payout_currency' => $refundCurrency,
                    'payout_amount' => $refundAmount,
                    'recipient_gets' => $refundAmount,
                    'cooling_off_hours' => (int) ($preview['cooling_off_hours'] ?? 24),
                    'timeline' => $timeline,
                    'note' => $input['note'] ?? null,
                ],
                'success',
            );

            $locked->update([
                'status' => 'cancelled',
                'next_payout_at' => null,
                'last_payout_at' => null,
                'total_profit_paid_bdt' => 0,
                'meta' => array_merge((array) ($locked->meta ?? []), [
                    'cancelled_at' => $cancelledAt->toIso8601String(),
                    'cancelled_transaction_reference' => $tx->tx_ref,
                    'cancelled_note' => $input['note'] ?? null,
                    'cancelled_wallet_credit_amount' => $refundAmount,
                    'cancelled_wallet_credit_currency' => $refundCurrency,
                    'cancelled_display_credit_amount' => (float) ($preview['refund_display_amount'] ?? 0),
                    'cancelled_display_credit_currency' => (string) ($preview['refund_display_currency'] ?? $activeCurrency),
                    'timeline' => $timeline,
                ]),
            ]);

            $this->createEvent(
                $locked,
                'cooling_off_cancel',
                'Investment cancelled',
                sprintf(
                    '%s was cancelled during the cooling-off window and %.2f %s was returned to your wallet.',
                    (string) $locked->title,
                    $refundAmount,
                    strtoupper($refundCurrency),
                ),
                (float) $locked->principal_bdt,
                $refundAmount,
                $refundCurrency,
                (string) $tx->tx_ref,
                [
                    'status' => 'cancelled',
                    'cooling_off_hours' => (int) ($preview['cooling_off_hours'] ?? 24),
                ],
                $cancelledAt,
            );

            return [
                'investment' => $this->serializePosition($locked->fresh(['events']), $activeCurrency, true),
                'cancellation' => $preview,
                'transaction' => $this->serializeTransaction($tx),
                'summary' => $this->summary($user->fresh(), $activeCurrency),
                'wallet' => [
                    'new_balance' => $this->walletFlow->displayBalance($wallet->fresh(), $activeCurrency),
                    'currency' => $activeCurrency,
                ],
            ];
        });
    }

    public function history(User $user, ?string $displayCurrency = null, int $limit = 50): array
    {
        $this->processDuePositionsForUser($user);
        $activeCurrency = $this->walletFlow->resolveCurrency($user, $displayCurrency);

        $activities = InvestmentPositionEvent::query()
            ->where('user_id', $user->id)
            ->latest('occurred_at')
            ->limit($limit)
            ->get()
            ->map(fn (InvestmentPositionEvent $event): array => $this->serializeActivity($event, $activeCurrency))
            ->values()
            ->all();

        return [
            'summary' => $this->summary($user, $activeCurrency),
            'activities' => $activities,
            'investments' => $activities,
        ];
    }

    public function processDuePositions(int $limit = 250): array
    {
        $positions = InvestmentPosition::query()
            ->where('status', 'active')
            ->where(function ($builder): void {
                $builder->where(function ($query): void {
                    $query->where('payout_frequency', 'monthly')
                        ->whereNotNull('next_payout_at')
                        ->where('next_payout_at', '<=', now());
                })->orWhere(function ($query): void {
                    $query->whereNotNull('maturity_at')
                        ->where('maturity_at', '<=', now());
                });
            })
            ->orderBy('next_payout_at')
            ->orderBy('maturity_at')
            ->limit($limit)
            ->get();

        return $this->processPositionsCollection($positions);
    }

    public function processDuePositionsForUser(User $user, int $limit = 50): array
    {
        $positions = $this->positionsQuery($user)
            ->where('status', 'active')
            ->where(function ($builder): void {
                $builder->where(function ($query): void {
                    $query->where('payout_frequency', 'monthly')
                        ->whereNotNull('next_payout_at')
                        ->where('next_payout_at', '<=', now());
                })->orWhere(function ($query): void {
                    $query->whereNotNull('maturity_at')
                        ->where('maturity_at', '<=', now());
                });
            })
            ->limit($limit)
            ->get();

        return $this->processPositionsCollection($positions);
    }

    public function serializePosition(InvestmentPosition $position, string $displayCurrency, bool $withEvents = false): array
    {
        $principalBdt = round((float) $position->principal_bdt, 2);
        $estimatedProfitBdt = round((float) $position->estimated_profit_bdt, 2);
        $estimatedTotalBdt = round((float) $position->estimated_total_value_bdt, 2);
        $profitPaidBdt = round((float) $position->total_profit_paid_bdt, 2);
        $remainingProfitBdt = round(max(0, $estimatedProfitBdt - $profitPaidBdt), 2);
        $progressPercent = 0;
        if ($position->started_at && $position->maturity_at) {
            $totalSeconds = max(1, $position->maturity_at->timestamp - $position->started_at->timestamp);
            $elapsedSeconds = min($totalSeconds, max(0, now()->timestamp - $position->started_at->timestamp));
            $progressPercent = round(($elapsedSeconds / $totalSeconds) * 100, 1);
        }
        $status = strtolower((string) $position->status);
        if (in_array($status, ['matured', 'redeemed', 'cancelled'], true)) {
            $progressPercent = 100;
        }
        $timeline = $this->timeline(
            $status,
            optional($position->started_at)?->toIso8601String(),
            optional($position->maturity_at)?->toIso8601String(),
            optional($position->next_payout_at)?->toIso8601String(),
            data_get($position->meta, 'redeemed_at'),
            data_get($position->meta, 'cancelled_at'),
        );
        $redemption = $this->redemptionState($position, $displayCurrency);
        $cancellation = $this->cancellationState($position, $displayCurrency);

        $payload = [
            'id' => $position->id,
            'reference' => (string) $position->reference,
            'title' => (string) $position->title,
            'subtitle' => (string) ($position->subtitle ?? ''),
            'badge' => (string) ($position->badge ?? ''),
            'risk_level' => (string) ($position->risk_level ?? 'balanced'),
            'status' => $status,
            'status_text' => (string) Str::of($status)->replace('_', ' ')->title(),
            'country_code' => (string) ($position->country_code ?? 'GLOBAL'),
            'principal_bdt' => $principalBdt,
            'principal_currency' => 'BDT',
            'wallet_debit_amount' => round((float) $position->wallet_debit_amount, 2),
            'wallet_debit_currency' => (string) $position->wallet_debit_currency,
            'wallet_fee_amount' => round((float) $position->wallet_fee_amount, 2),
            'wallet_total_debit_amount' => round((float) $position->wallet_total_debit_amount, 2),
            'display_wallet_total_debit' => round((float) $position->wallet_total_debit_amount, 2),
            'fx_rate' => round((float) $position->fx_rate_to_bdt, 4),
            'fx_label' => sprintf('1 %s = %.4f BDT', (string) $position->wallet_debit_currency, (float) $position->fx_rate_to_bdt),
            'expected_apy' => round((float) $position->expected_apy, 2),
            'tenure_months' => (int) $position->tenure_months,
            'payout_frequency' => (string) $position->payout_frequency,
            'payout_frequency_label' => $this->payoutFrequencyLabel((string) $position->payout_frequency),
            'started_at' => optional($position->started_at)?->toIso8601String(),
            'next_payout_at' => optional($position->next_payout_at)?->toIso8601String(),
            'maturity_at' => optional($position->maturity_at)?->toIso8601String(),
            'last_payout_at' => optional($position->last_payout_at)?->toIso8601String(),
            'total_profit_paid_bdt' => $profitPaidBdt,
            'estimated_profit_bdt' => $estimatedProfitBdt,
            'estimated_total_value_bdt' => $estimatedTotalBdt,
            'remaining_profit_bdt' => $remainingProfitBdt,
            'progress_percent' => $progressPercent,
            'days_remaining' => $position->maturity_at ? max(0, now()->diffInDays($position->maturity_at, false)) : null,
            'days_active' => (int) ($redemption['days_active'] ?? 0),
            'display_principal_amount' => $this->walletFlow->convertAmount($principalBdt, 'BDT', $displayCurrency),
            'display_principal_currency' => $displayCurrency,
            'display_estimated_total_value' => $this->walletFlow->convertAmount($estimatedTotalBdt, 'BDT', $displayCurrency),
            'display_estimated_total_value_currency' => $displayCurrency,
            'display_profit_paid' => $this->walletFlow->convertAmount($profitPaidBdt, 'BDT', $displayCurrency),
            'display_profit_paid_currency' => $displayCurrency,
            'can_redeem' => (bool) ($redemption['can_redeem'] ?? false),
            'redeem_reason' => $redemption['reason'] ?? null,
            'redeem_available_at' => $redemption['redeem_available_at'] ?? null,
            'minimum_holding_days' => (int) ($redemption['minimum_holding_days'] ?? 0),
            'early_exit_fee_bdt' => round((float) ($redemption['exit_fee_bdt'] ?? 0), 2),
            'forfeited_profit_bdt' => round((float) ($redemption['forfeited_profit_bdt'] ?? 0), 2),
            'estimated_exit_payout_bdt' => round((float) ($redemption['net_payout_bdt'] ?? 0), 2),
            'estimated_exit_payout_wallet' => round((float) ($redemption['wallet_credit_amount'] ?? 0), 2),
            'estimated_exit_payout_wallet_currency' => (string) ($redemption['wallet_credit_currency'] ?? $displayCurrency),
            'redeemed_at' => data_get($position->meta, 'redeemed_at'),
            'redeemed_transaction_reference' => data_get($position->meta, 'redeemed_transaction_reference'),
            'can_cancel' => (bool) ($cancellation['can_cancel'] ?? false),
            'cancel_reason' => $cancellation['reason'] ?? null,
            'cancel_available_until' => $cancellation['cancel_available_until'] ?? null,
            'cooling_off_hours' => (int) ($cancellation['cooling_off_hours'] ?? 0),
            'cancelled_at' => data_get($position->meta, 'cancelled_at'),
            'cancelled_transaction_reference' => data_get($position->meta, 'cancelled_transaction_reference'),
            'cancel_refund_amount' => round((float) ($cancellation['refund_display_amount'] ?? 0), 2),
            'cancel_refund_currency' => (string) ($cancellation['refund_display_currency'] ?? $displayCurrency),
            'timeline' => $timeline,
            'note' => data_get($position->meta, 'note'),
            'capital_protection' => data_get($position->meta, 'capital_protection'),
        ];

        if ($withEvents) {
            $payload['activity'] = $position->events
                ->map(fn (InvestmentPositionEvent $event): array => $this->serializeActivity($event, $displayCurrency))
                ->values()
                ->all();
        }

        return $payload;
    }

    public function serializeActivity(InvestmentPositionEvent $event, string $displayCurrency): array
    {
        $amountBdt = round((float) ($event->amount_bdt ?? 0), 2);
        $walletCurrency = strtoupper((string) ($event->wallet_currency ?: $displayCurrency));
        $walletAmount = round((float) ($event->wallet_amount ?? 0), 2);
        $position = $event->relationLoaded('investmentPosition')
            ? $event->investmentPosition
            : InvestmentPosition::query()->find($event->investment_position_id);

        return [
            'id' => $event->id,
            'reference' => (string) ($event->related_reference ?: optional($position)->reference ?: 'INV'),
            'related_reference' => (string) ($event->related_reference ?: ''),
            'type' => (string) $event->event_type,
            'title' => (string) $event->title,
            'subtitle' => (string) ($event->description ?? ''),
            'status' => (string) data_get($event->meta, 'status', 'success'),
            'status_text' => (string) Str::of((string) data_get($event->meta, 'status', 'success'))->replace('_', ' ')->title(),
            'amount_bdt' => $amountBdt,
            'wallet_amount' => $walletAmount,
            'wallet_currency' => $walletCurrency,
            'display_amount' => $walletAmount > 0 ? $walletAmount : $this->walletFlow->convertAmount($amountBdt, 'BDT', $displayCurrency),
            'display_currency' => $walletAmount > 0 ? $walletCurrency : $displayCurrency,
            'occurred_at' => optional($event->occurred_at)?->toIso8601String(),
            'occurred_at_diff' => optional($event->occurred_at)?->diffForHumans(),
            'investment_reference' => optional($position)->reference,
            'investment_title' => optional($position)->title,
            'bucket' => match ((string) $event->event_type) {
                'profit_payout' => 'Returns',
                'matured' => 'Maturity',
                'early_exit' => 'Exits',
                'cooling_off_cancel' => 'Cancellations',
                default => 'Deposits',
            },
        ];
    }

    public function serializeTransaction(Transaction $transaction): array
    {
        $meta = is_array($transaction->meta) ? $transaction->meta : [];

        return [
            'id' => $transaction->id,
            'reference' => $transaction->tx_ref,
            'type' => $transaction->type,
            'status' => $transaction->status,
            'status_text' => (string) Str::of((string) $transaction->status)->replace('_', ' ')->title(),
            'amount' => (float) $transaction->amount,
            'fee' => (float) $transaction->fee,
            'net_amount' => (float) $transaction->net_amount,
            'currency' => (string) $transaction->currency,
            'created_at' => optional($transaction->created_at)?->toIso8601String(),
            'note' => $meta['note'] ?? $transaction->description,
            'timeline' => is_array($meta['timeline'] ?? null) ? $meta['timeline'] : [],
        ];
    }

    public function summary(User $user, string $displayCurrency): array
    {
        $positions = $this->positionsQuery($user)->get();
        $active = $positions->where('status', 'active');
        $matured = $positions->where('status', 'matured');
        $redeemed = $positions->where('status', 'redeemed');
        $cancelled = $positions->where('status', 'cancelled');
        $totalInvestedBdt = round((float) $positions->sum('principal_bdt'), 2);
        $activePrincipalBdt = round((float) $active->sum('principal_bdt'), 2);
        $expectedPortfolioValueBdt = round((float) $active->sum('estimated_total_value_bdt'), 2);
        $profitPaidBdt = round((float) $positions->sum('total_profit_paid_bdt'), 2);
        $redeemedValueBdt = round((float) $redeemed->sum(fn (InvestmentPosition $position): float => (float) data_get($position->meta, 'redeemed_principal_credit_bdt', 0)), 2);
        $cancelledValueBdt = round((float) $cancelled->sum(fn (InvestmentPosition $position): float => (float) $position->wallet_total_debit_amount > 0
            ? $this->walletFlow->convertAmount((float) $position->wallet_total_debit_amount, (string) $position->wallet_debit_currency, 'BDT')
            : 0), 2);
        $nextPayoutAt = $active
            ->filter(fn (InvestmentPosition $position): bool => $position->next_payout_at !== null || $position->maturity_at !== null)
            ->sortBy(function (InvestmentPosition $position) {
                return ($position->next_payout_at ?? $position->maturity_at)?->timestamp ?? PHP_INT_MAX;
            })
            ->first();
        $activeRiskMix = $active
            ->groupBy(fn (InvestmentPosition $position): string => (string) ($position->risk_level ?? 'balanced'))
            ->map(fn (Collection $rows): int => $rows->count())
            ->all();

        return [
            'active_currency' => $displayCurrency,
            'total_positions' => $positions->count(),
            'active_count' => $active->count(),
            'matured_count' => $matured->count(),
            'redeemed_count' => $redeemed->count(),
            'cancelled_count' => $cancelled->count(),
            'total_invested_bdt' => $totalInvestedBdt,
            'active_principal_bdt' => $activePrincipalBdt,
            'expected_portfolio_value_bdt' => $expectedPortfolioValueBdt,
            'profit_paid_bdt' => $profitPaidBdt,
            'redeemed_value_bdt' => $redeemedValueBdt,
            'cancelled_value_bdt' => $cancelledValueBdt,
            'total_invested_wallet' => $this->walletFlow->convertAmount($totalInvestedBdt, 'BDT', $displayCurrency),
            'active_principal_wallet' => $this->walletFlow->convertAmount($activePrincipalBdt, 'BDT', $displayCurrency),
            'expected_portfolio_value_wallet' => $this->walletFlow->convertAmount($expectedPortfolioValueBdt, 'BDT', $displayCurrency),
            'profit_paid_wallet' => $this->walletFlow->convertAmount($profitPaidBdt, 'BDT', $displayCurrency),
            'redeemed_value_wallet' => $this->walletFlow->convertAmount($redeemedValueBdt, 'BDT', $displayCurrency),
            'cancelled_value_wallet' => $this->walletFlow->convertAmount($cancelledValueBdt, 'BDT', $displayCurrency),
            'next_update_at' => optional($nextPayoutAt?->next_payout_at ?? $nextPayoutAt?->maturity_at)?->toIso8601String(),
            'risk_mix' => $activeRiskMix,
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
        $hasActiveInvestment = $this->positionsQuery($user)->where('status', 'active')->exists();
        $eligible = $kycApproved && $profileReady;
        $reason = $eligible
            ? 'Eligible to start investing.'
            : ($kycApproved ? 'Complete your profile to access investment products.' : 'Main KYC approval is required before you can invest.');

        return [
            'eligible' => $eligible,
            'reason' => $reason,
            'kyc_status' => $kycStatus,
            'country_code' => $countryCode ?: null,
            'profile_ready' => $profileReady,
            'missing_fields' => $missing,
            'has_active_investment' => $hasActiveInvestment,
            'active_currency' => $activeCurrency,
            'available_wallet_balance' => $this->walletFlow->displayBalance($wallet, $activeCurrency),
            'available_wallet_currency' => $activeCurrency,
        ];
    }

    public function products(User $user, ?string $displayCurrency = null): array
    {
        $activeCurrency = $this->walletFlow->resolveCurrency($user, $displayCurrency);
        $eligibility = $this->eligibility($user, $activeCurrency);

        return $this->catalog()
            ->map(function (ServiceCatalogItem $item) use ($activeCurrency, $eligibility): array {
                $meta = is_array($item->meta) ? $item->meta : [];
                $minAmountBdt = round((float) ($meta['min_amount_bdt'] ?? $meta['min_amount'] ?? 0), 2);
                $maxAmountBdt = round((float) ($meta['max_amount_bdt'] ?? ($minAmountBdt * 10 ?: 100000)), 2);
                $expectedApy = round((float) ($meta['expected_apy'] ?? $meta['apy'] ?? 0), 2);
                $tenureMonths = (int) ($meta['tenure_months'] ?? 3);
                $payoutFrequency = (string) ($meta['payout_frequency'] ?? 'maturity');

                return [
                    'id' => (string) ($item->code ?: ('investment-'.$item->id)),
                    'title' => (string) $item->title,
                    'subtitle' => (string) ($item->subtitle ?? ''),
                    'description' => (string) ($meta['description'] ?? $item->subtitle ?? ''),
                    'badge' => (string) ($meta['badge'] ?? ''),
                    'risk_level' => (string) ($meta['risk_level'] ?? 'balanced'),
                    'country_code' => (string) ($meta['country_code'] ?? 'GLOBAL'),
                    'tenure_months' => $tenureMonths,
                    'expected_apy' => $expectedApy,
                    'min_amount_bdt' => $minAmountBdt,
                    'max_amount_bdt' => $maxAmountBdt,
                    'min_amount_wallet' => $this->walletFlow->convertAmount($minAmountBdt, 'BDT', $activeCurrency),
                    'min_amount_wallet_currency' => $activeCurrency,
                    'payout_frequency' => $payoutFrequency,
                    'payout_frequency_label' => $this->payoutFrequencyLabel($payoutFrequency),
                    'platform_fee_percent' => round((float) ($meta['platform_fee_percent'] ?? 0), 4),
                    'capital_protection' => (string) ($meta['capital_protection'] ?? ''),
                    'cooling_off_hours' => max(1, (int) ($meta['cooling_off_hours'] ?? 24)),
                    'allow_early_exit' => (bool) ($meta['allow_early_exit'] ?? true),
                    'minimum_holding_days' => max(1, (int) ($meta['minimum_holding_days'] ?? 7)),
                    'early_exit_fee_percent' => round((float) ($meta['early_exit_fee_percent'] ?? 1.25), 4),
                    'early_exit_min_fee_bdt' => round((float) ($meta['early_exit_min_fee_bdt'] ?? 100), 2),
                    'is_eligible' => (bool) ($eligibility['eligible'] ?? false),
                ];
            })
            ->values()
            ->all();
    }

    private function processPositionsCollection(Collection $positions): array
    {
        $processed = 0;
        $payouts = 0;
        $maturities = 0;

        foreach ($positions as $position) {
            if (! $position instanceof InvestmentPosition) {
                continue;
            }

            $result = $this->processSinglePosition($position);
            $processed += (int) ($result['processed'] ?? 0);
            $payouts += (int) ($result['payouts'] ?? 0);
            $maturities += (int) ($result['maturities'] ?? 0);
        }

        return ['processed' => $processed, 'payouts' => $payouts, 'maturities' => $maturities];
    }

    private function processSinglePosition(InvestmentPosition $position): array
    {
        return DB::transaction(function () use ($position): array {
            /** @var InvestmentPosition $locked */
            $locked = InvestmentPosition::query()->whereKey($position->id)->lockForUpdate()->firstOrFail();
            if ((string) $locked->status !== 'active') {
                return ['processed' => 0, 'payouts' => 0, 'maturities' => 0];
            }

            /** @var User $user */
            $user = $locked->user()->firstOrFail();
            $walletCurrency = $this->walletFlow->resolveCurrency($user);
            $wallet = $this->walletFlow->walletFor($user, $walletCurrency);

            if ($locked->maturity_at && $locked->maturity_at->lte(now())) {
                $remainingProfitBdt = round(max(0, (float) $locked->estimated_profit_bdt - (float) $locked->total_profit_paid_bdt), 2);
                $maturityCreditBdt = round((float) $locked->principal_bdt + $remainingProfitBdt, 2);
                $maturityCreditWallet = round($this->walletFlow->convertAmount($maturityCreditBdt, 'BDT', $walletCurrency), 2);

                $tx = $this->walletFlow->record(
                    $user,
                    $wallet,
                    'investment_maturity',
                    'credit',
                    $maturityCreditWallet,
                    0,
                    $maturityCreditWallet,
                    'Investment maturity released',
                    [
                        'parent_investment_reference' => $locked->reference,
                        'product_code' => $locked->product_code,
                        'offer_label' => $locked->title,
                        'principal_bdt' => (float) $locked->principal_bdt,
                        'profit_bdt' => $remainingProfitBdt,
                        'payout_currency' => $walletCurrency,
                        'payout_amount' => $maturityCreditWallet,
                        'recipient_gets' => $maturityCreditWallet,
                        'timeline' => $this->timeline('matured', optional($locked->started_at)?->toIso8601String(), optional($locked->maturity_at)?->toIso8601String(), optional($locked->next_payout_at)?->toIso8601String()),
                    ],
                    'success',
                );

                $locked->update([
                    'status' => 'matured',
                    'next_payout_at' => null,
                    'last_payout_at' => now(),
                    'total_profit_paid_bdt' => round((float) $locked->estimated_profit_bdt, 2),
                    'meta' => array_merge((array) ($locked->meta ?? []), ['maturity_transaction_reference' => $tx->tx_ref]),
                ]);

                $this->createEvent(
                    $locked,
                    'matured',
                    'Investment matured',
                    sprintf('%s reached maturity and %.2f BDT was released.', (string) $locked->title, $maturityCreditBdt),
                    $maturityCreditBdt,
                    $maturityCreditWallet,
                    $walletCurrency,
                    (string) $tx->tx_ref,
                    ['status' => 'matured'],
                );

                return ['processed' => 1, 'payouts' => 0, 'maturities' => 1];
            }

            if ((string) $locked->payout_frequency === 'monthly' && $locked->next_payout_at && $locked->next_payout_at->lte(now())) {
                $scheduledProfitBdt = round((float) $locked->estimated_profit_bdt / max(1, (int) $locked->tenure_months), 2);
                $remainingProfitBdt = round(max(0, (float) $locked->estimated_profit_bdt - (float) $locked->total_profit_paid_bdt), 2);
                $profitPayoutBdt = round(min($remainingProfitBdt, $scheduledProfitBdt), 2);
                if ($profitPayoutBdt <= 0) {
                    $locked->update(['next_payout_at' => null]);

                    return ['processed' => 0, 'payouts' => 0, 'maturities' => 0];
                }

                $profitWallet = round($this->walletFlow->convertAmount($profitPayoutBdt, 'BDT', $walletCurrency), 2);
                $tx = $this->walletFlow->record(
                    $user,
                    $wallet,
                    'investment_return',
                    'credit',
                    $profitWallet,
                    0,
                    $profitWallet,
                    'Investment profit payout',
                    [
                        'parent_investment_reference' => $locked->reference,
                        'product_code' => $locked->product_code,
                        'offer_label' => $locked->title,
                        'profit_bdt' => $profitPayoutBdt,
                        'payout_currency' => $walletCurrency,
                        'payout_amount' => $profitWallet,
                        'recipient_gets' => $profitWallet,
                    ],
                    'success',
                );

                $nextPayout = $locked->next_payout_at->copy()->addMonthNoOverflow();
                if ($locked->maturity_at && $nextPayout->gt($locked->maturity_at)) {
                    $nextPayout = $locked->maturity_at->copy();
                }

                $locked->update([
                    'total_profit_paid_bdt' => round((float) $locked->total_profit_paid_bdt + $profitPayoutBdt, 2),
                    'last_payout_at' => now(),
                    'next_payout_at' => $nextPayout,
                    'meta' => array_merge((array) ($locked->meta ?? []), ['last_profit_transaction_reference' => $tx->tx_ref]),
                ]);

                $this->createEvent(
                    $locked,
                    'profit_payout',
                    'Monthly profit paid',
                    sprintf('%s generated a monthly payout of %.2f BDT.', (string) $locked->title, $profitPayoutBdt),
                    $profitPayoutBdt,
                    $profitWallet,
                    $walletCurrency,
                    (string) $tx->tx_ref,
                    ['status' => 'success'],
                );

                return ['processed' => 1, 'payouts' => 1, 'maturities' => 0];
            }

            return ['processed' => 0, 'payouts' => 0, 'maturities' => 0];
        });
    }

    private function createEvent(
        InvestmentPosition $position,
        string $eventType,
        string $title,
        ?string $description,
        ?float $amountBdt,
        ?float $walletAmount,
        ?string $walletCurrency,
        ?string $relatedReference,
        array $meta = [],
        ?Carbon $occurredAt = null,
    ): InvestmentPositionEvent {
        return InvestmentPositionEvent::create([
            'investment_position_id' => $position->id,
            'user_id' => $position->user_id,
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

    private function recentActivity(User $user, string $displayCurrency, int $limit = 5): array
    {
        return InvestmentPositionEvent::query()
            ->where('user_id', $user->id)
            ->latest('occurred_at')
            ->limit($limit)
            ->get()
            ->map(fn (InvestmentPositionEvent $event): array => $this->serializeActivity($event, $displayCurrency))
            ->values()
            ->all();
    }

    private function findPositionForUser(User $user, string $id): InvestmentPosition
    {
        return $this->positionsQuery($user)
            ->where(function ($builder) use ($id): void {
                $builder->where('id', $id)->orWhere('reference', urldecode($id));
            })
            ->with(['events'])
            ->firstOrFail();
    }

    private function findProductById(string $id, ?User $user = null, ?string $displayCurrency = null): ?array
    {
        $lookupUser = $user ?? new User(['country_code' => 'GLOBAL']);
        $currency = $displayCurrency ?? 'BDT';

        return collect($this->products($lookupUser, $currency))
            ->first(fn (array $product): bool => (string) $product['id'] === $id);
    }

    private function positionsQuery(User $user)
    {
        return InvestmentPosition::query()->where('user_id', $user->id);
    }

    private function redemptionState(InvestmentPosition $position, string $displayCurrency, bool $strict = false): array
    {
        /** @var User $user */
        $user = $position->relationLoaded('user')
            ? $position->user
            : $position->user()->firstOrFail();
        $product = $this->findProductById((string) $position->product_code, $user, $displayCurrency) ?? [];
        $status = strtolower(trim((string) $position->status));
        $allowEarlyExit = (bool) data_get($position->meta, 'allow_early_exit', data_get($product, 'allow_early_exit', true));
        $minimumHoldingDays = max(1, (int) data_get($position->meta, 'minimum_holding_days', data_get($product, 'minimum_holding_days', 7)));
        $exitFeePercent = round((float) data_get($position->meta, 'early_exit_fee_percent', data_get($product, 'early_exit_fee_percent', 1.25)), 4);
        $exitMinFeeBdt = round((float) data_get($position->meta, 'early_exit_min_fee_bdt', data_get($product, 'early_exit_min_fee_bdt', 100)), 2);
        $startedAt = $position->started_at;
        $redeemAvailableAt = $startedAt?->copy()->addDays($minimumHoldingDays);
        $daysActive = $startedAt ? max(0, $startedAt->diffInDays(now())) : 0;

        $canRedeem = true;
        $reason = null;
        if ($status === 'redeemed') {
            $canRedeem = false;
            $reason = 'This investment has already been closed early and credited back to your wallet.';
        } elseif ($status === 'matured') {
            $canRedeem = false;
            $reason = 'This investment has already reached maturity. No early exit is required.';
        } elseif ($status !== 'active') {
            $canRedeem = false;
            $reason = 'Only active investments can be exited early.';
        } elseif (! $allowEarlyExit) {
            $canRedeem = false;
            $reason = 'This product does not allow early exit.';
        } elseif ($redeemAvailableAt && now()->lt($redeemAvailableAt)) {
            $canRedeem = false;
            $reason = sprintf(
                'Early exit becomes available on %s after the %d-day holding period.',
                $redeemAvailableAt->toDateString(),
                $minimumHoldingDays,
            );
        }

        $principalBdt = round((float) $position->principal_bdt, 2);
        $profitPaidBdt = round((float) $position->total_profit_paid_bdt, 2);
        $forfeitedProfitBdt = round(max(0, (float) $position->estimated_profit_bdt - $profitPaidBdt), 2);
        $grossPayoutBdt = $principalBdt;
        $exitFeeBdt = round(min($grossPayoutBdt, max($exitMinFeeBdt, $grossPayoutBdt * ($exitFeePercent / 100))), 2);
        $netPayoutBdt = round(max(0, $grossPayoutBdt - $exitFeeBdt), 2);
        $walletCreditAmount = round($this->walletFlow->convertAmount($netPayoutBdt, 'BDT', $displayCurrency), 2);
        $walletFeeAmount = round($this->walletFlow->convertAmount($exitFeeBdt, 'BDT', $displayCurrency), 2);
        $fxRate = round($this->walletFlow->convertAmount(1, $displayCurrency, 'BDT'), 4);

        if ($strict && ! $canRedeem) {
            throw ValidationException::withMessages([
                'reference' => [$reason ?: 'This investment cannot be exited early.'],
            ]);
        }

        return [
            'can_redeem' => $canRedeem,
            'reason' => $reason,
            'allow_early_exit' => $allowEarlyExit,
            'minimum_holding_days' => $minimumHoldingDays,
            'days_active' => $daysActive,
            'redeem_available_at' => $redeemAvailableAt?->toIso8601String(),
            'exit_fee_percent' => $exitFeePercent,
            'exit_fee_bdt' => $exitFeeBdt,
            'exit_fee_wallet_amount' => $walletFeeAmount,
            'principal_bdt' => $principalBdt,
            'profit_paid_bdt' => $profitPaidBdt,
            'forfeited_profit_bdt' => $forfeitedProfitBdt,
            'gross_payout_bdt' => $grossPayoutBdt,
            'net_payout_bdt' => $netPayoutBdt,
            'wallet_credit_amount' => $walletCreditAmount,
            'wallet_credit_currency' => $displayCurrency,
            'fx_rate' => $fxRate,
            'fx_label' => sprintf('1 %s = %.4f BDT', $displayCurrency, $fxRate),
        ];
    }

    private function cancellationState(InvestmentPosition $position, string $displayCurrency, bool $strict = false): array
    {
        $status = strtolower(trim((string) $position->status));
        $startedAt = $position->started_at;
        $coolingOffHours = max(1, (int) data_get($position->meta, 'cooling_off_hours', 24));
        $cancelAvailableUntil = $startedAt?->copy()->addHours($coolingOffHours);
        $refundOriginalCurrency = strtoupper((string) ($position->wallet_debit_currency ?: $displayCurrency));
        $refundOriginalAmount = round((float) $position->wallet_total_debit_amount, 2);
        $refundDisplayAmount = round($this->walletFlow->convertAmount($refundOriginalAmount, $refundOriginalCurrency, $displayCurrency), 2);

        $canCancel = true;
        $reason = null;
        if ($status === 'cancelled') {
            $canCancel = false;
            $reason = 'This investment was already cancelled during the cooling-off window.';
        } elseif ($status === 'redeemed') {
            $canCancel = false;
            $reason = 'This investment has already been closed early.';
        } elseif ($status === 'matured') {
            $canCancel = false;
            $reason = 'This investment already reached maturity.';
        } elseif ($status !== 'active') {
            $canCancel = false;
            $reason = 'Only active investments can be cancelled during cooling-off.';
        } elseif ((float) $position->total_profit_paid_bdt > 0) {
            $canCancel = false;
            $reason = 'Cooling-off cancellation is no longer available after profit has been paid.';
        } elseif ($cancelAvailableUntil && now()->gt($cancelAvailableUntil)) {
            $canCancel = false;
            $reason = sprintf(
                'Cooling-off cancellation expired on %s.',
                $cancelAvailableUntil->toDateTimeString(),
            );
        }

        if ($strict && ! $canCancel) {
            throw ValidationException::withMessages([
                'reference' => [$reason ?: 'This investment can no longer be cancelled.'],
            ]);
        }

        return [
            'can_cancel' => $canCancel,
            'reason' => $reason,
            'cooling_off_hours' => $coolingOffHours,
            'cancel_available_until' => $cancelAvailableUntil?->toIso8601String(),
            'refund_original_amount' => $refundOriginalAmount,
            'refund_original_currency' => $refundOriginalCurrency,
            'refund_display_amount' => $refundDisplayAmount,
            'refund_display_currency' => $displayCurrency,
        ];
    }

    private function catalog(): Collection
    {
        $catalog = ServiceCatalogItem::query()
            ->where('module', 'investment')
            ->where('category', 'plan')
            ->where('is_active', true)
            ->orderBy('sort_order')
            ->get();

        if ($catalog->isNotEmpty()) {
            return $catalog;
        }

        return collect([
            new ServiceCatalogItem([
                'code' => 'invest_smart_reserve_3m',
                'title' => 'Smart Reserve',
                'subtitle' => 'Short-term capital-aware portfolio with scheduled returns.',
                'meta' => [
                    'badge' => 'Low Risk',
                    'risk_level' => 'conservative',
                    'country_code' => 'GLOBAL',
                    'tenure_months' => 3,
                    'expected_apy' => 9.25,
                    'min_amount_bdt' => 5000,
                    'max_amount_bdt' => 150000,
                    'payout_frequency' => 'maturity',
                    'platform_fee_percent' => 0.35,
                    'cooling_off_hours' => 24,
                    'description' => 'A conservative 3-month allocation designed to preserve capital while targeting steady growth.',
                    'capital_protection' => 'Managed portfolio with maturity payout',
                    'allow_early_exit' => true,
                    'minimum_holding_days' => 7,
                    'early_exit_fee_percent' => 0.75,
                    'early_exit_min_fee_bdt' => 80,
                ],
            ]),
            new ServiceCatalogItem([
                'code' => 'invest_income_plus_6m',
                'title' => 'Income Plus',
                'subtitle' => 'Monthly income-oriented portfolio with scheduled distributions.',
                'meta' => [
                    'badge' => 'Monthly Payout',
                    'risk_level' => 'balanced',
                    'country_code' => 'GLOBAL',
                    'tenure_months' => 6,
                    'expected_apy' => 11.8,
                    'min_amount_bdt' => 10000,
                    'max_amount_bdt' => 250000,
                    'payout_frequency' => 'monthly',
                    'platform_fee_percent' => 0.45,
                    'cooling_off_hours' => 24,
                    'description' => 'Built for users who want monthly profit distributions without leaving the NyZen wallet ecosystem.',
                    'capital_protection' => 'Monthly payout plan with maturity principal release',
                    'allow_early_exit' => true,
                    'minimum_holding_days' => 7,
                    'early_exit_fee_percent' => 1.10,
                    'early_exit_min_fee_bdt' => 100,
                ],
            ]),
            new ServiceCatalogItem([
                'code' => 'invest_growth_max_12m',
                'title' => 'Growth Max',
                'subtitle' => 'Longer-term allocation targeting stronger upside.',
                'meta' => [
                    'badge' => 'Long Term',
                    'risk_level' => 'growth',
                    'country_code' => 'GLOBAL',
                    'tenure_months' => 12,
                    'expected_apy' => 14.4,
                    'min_amount_bdt' => 25000,
                    'max_amount_bdt' => 500000,
                    'payout_frequency' => 'maturity',
                    'platform_fee_percent' => 0.55,
                    'cooling_off_hours' => 24,
                    'description' => 'A 12-month growth portfolio for users comfortable locking funds longer for a higher projected return.',
                    'capital_protection' => 'Long-term maturity payout structure',
                    'allow_early_exit' => true,
                    'minimum_holding_days' => 10,
                    'early_exit_fee_percent' => 1.50,
                    'early_exit_min_fee_bdt' => 150,
                ],
            ]),
        ]);
    }

    private function payoutFrequencyLabel(string $frequency): string
    {
        return match (strtolower(trim($frequency))) {
            'monthly' => 'Monthly profit payout',
            default => 'Profit paid at maturity',
        };
    }

    private function timeline(string $status, ?string $startedAt, ?string $maturityAt, ?string $nextPayoutAt, ?string $redeemedAt = null, ?string $cancelledAt = null): array
    {
        $normalized = strtolower(trim($status));
        $isMatured = $normalized === 'matured';
        $isRedeemed = $normalized === 'redeemed';
        $isCancelled = $normalized === 'cancelled';

        return array_values(array_filter([
            [
                'code' => 'subscribed',
                'label' => 'Subscribed',
                'description' => 'NyZen locked your principal and activated the selected portfolio.',
                'at' => $startedAt,
                'state' => $startedAt ? 'done' : 'todo',
            ],
            [
                'code' => 'active',
                'label' => 'Portfolio Active',
                'description' => 'The investment is currently generating projected returns.',
                'at' => $startedAt,
                'state' => $startedAt ? (($isMatured || $isRedeemed) ? 'done' : 'active') : 'todo',
            ],
            $nextPayoutAt ? [
                'code' => 'payout',
                'label' => 'Next Profit Event',
                'description' => 'The next scheduled profit payout date.',
                'at' => $nextPayoutAt,
                'state' => $isMatured ? 'done' : 'todo',
            ] : null,
            ! ($isRedeemed || $isCancelled) ? [
                'code' => 'maturity',
                'label' => 'Maturity',
                'description' => 'Principal and remaining profit are released at maturity.',
                'at' => $maturityAt,
                'state' => $isMatured ? 'done' : 'todo',
            ] : null,
            $isRedeemed ? [
                'code' => 'redeemed',
                'label' => 'Closed Early',
                'description' => 'NyZen credited your principal back after applying the early exit fee.',
                'at' => $redeemedAt,
                'state' => $redeemedAt ? 'done' : 'active',
            ] : null,
            $isCancelled ? [
                'code' => 'cancelled',
                'label' => 'Cancelled',
                'description' => 'NyZen reversed the initial debit during the cooling-off window.',
                'at' => $cancelledAt,
                'state' => $cancelledAt ? 'done' : 'active',
            ] : null,
        ]));
    }
}
