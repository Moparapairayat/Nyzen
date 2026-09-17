<?php

namespace App\Services;

use App\Models\BenefitCoupon;
use App\Models\BenefitCouponUserState;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Validation\ValidationException;

class BenefitCouponService
{
    public function listForUser(User $user, array $filters = []): array
    {
        $query = BenefitCoupon::query()
            ->with(['userStates' => fn ($builder) => $builder->where('user_id', $user->id)])
            ->where(function ($builder) use ($user): void {
                $builder->where('is_active', true)
                    ->orWhereHas('userStates', fn ($stateQuery) => $stateQuery->where('user_id', $user->id));
            })
            ->orderByDesc('is_featured')
            ->orderBy('sort_order')
            ->orderBy('id');

        $allCoupons = $query->get()
            ->map(fn (BenefitCoupon $coupon): array => $this->serializeCoupon($user, $coupon))
            ->values();

        $coupons = $allCoupons
            ->filter(fn (array $coupon): bool => $this->matchesFilters($coupon, $filters))
            ->values();

        $limit = (int) ($filters['limit'] ?? 0);
        if ($limit > 0) {
            $coupons = $coupons->take($limit)->values();
        }

        return [
            'coupons' => $coupons->all(),
            'meta' => [
                'total' => $coupons->count(),
                'summary' => $this->buildSummary($allCoupons->all()),
                'categories' => $allCoupons
                    ->pluck('category')
                    ->filter(fn ($value) => is_string($value) && trim($value) !== '')
                    ->unique()
                    ->values()
                    ->all(),
            ],
            'recent_activity' => $this->buildRecentActivity($user),
        ];
    }

    public function detailForUser(User $user, BenefitCoupon $coupon): array
    {
        $coupon->load(['userStates' => fn ($builder) => $builder->where('user_id', $user->id)]);

        return [
            'coupon' => $this->serializeCoupon($user, $coupon, true),
        ];
    }

    public function saveForUser(User $user, BenefitCoupon $coupon, bool $saved = true): array
    {
        $state = $this->upsertState($user, $coupon, [
            'is_saved' => $saved,
            'saved_at' => $saved ? now() : null,
        ]);

        $coupon->setRelation('userStates', collect([$state]));

        return [
            'coupon' => $this->serializeCoupon($user, $coupon, true),
        ];
    }

    public function previewForUser(User $user, BenefitCoupon $coupon, array $payload): array
    {
        $amount = round((float) ($payload['amount'] ?? 0), 2);
        $currency = strtoupper((string) ($payload['currency'] ?? 'USD'));

        if ($amount <= 0) {
            throw ValidationException::withMessages([
                'amount' => ['Enter a valid payment amount.'],
            ]);
        }

        [$serializedCoupon, $discount] = $this->validateCouponUsage($user, $coupon, $amount, $currency);

        return [
            'coupon' => [
                'id' => $serializedCoupon['id'],
                'code' => $serializedCoupon['code'],
                'status' => $serializedCoupon['status'],
                'saved' => $serializedCoupon['saved'],
                'can_use' => $serializedCoupon['can_use'],
                'discount_amount' => $discount,
                'discount_type' => $serializedCoupon['discount_type'],
                'title' => $serializedCoupon['title'],
                'min_spend' => $serializedCoupon['minSpend'],
            ],
            'preview' => (bool) ($payload['preview'] ?? false),
            'amount' => $amount,
            'discount' => [
                'amount' => $discount,
                'type' => $serializedCoupon['discount_type'],
            ],
            'final_amount' => round(max($amount - $discount, 0), 2),
            'message' => $discount > 0
                ? sprintf('This coupon saves %.2f %s on the current payment.', $discount, $currency)
                : 'This coupon is available for the current payment.',
        ];
    }

    public function resolveCouponForPayment(
        User $user,
        mixed $couponId,
        ?string $couponCode,
        float $amount,
        string $currency,
    ): array {
        $coupon = BenefitCoupon::query()
            ->when($couponId !== null && $couponId !== '', fn ($builder) => $builder->whereKey($couponId))
            ->when(
                ($couponId === null || $couponId === '') && $couponCode !== null && trim($couponCode) !== '',
                fn ($builder) => $builder->where('coupon_code', strtoupper(trim($couponCode))),
            )
            ->firstOrFail();

        $coupon->load(['userStates' => fn ($builder) => $builder->where('user_id', $user->id)]);

        [$payload, $discount] = $this->validateCouponUsage(
            $user,
            $coupon,
            round($amount, 2),
            strtoupper($currency),
        );

        return [
            'coupon' => $coupon,
            'payload' => $payload,
            'discount_amount' => $discount,
        ];
    }

    public function markRedeemed(
        User $user,
        BenefitCoupon $coupon,
        string $paymentReference,
        float $discountAmount,
        array $meta = [],
    ): void {
        $existingState = $this->findState($user, $coupon);

        $this->upsertState($user, $coupon, [
            'redeem_count' => (int) ($existingState?->redeem_count ?? 0) + 1,
            'redeemed_at' => now(),
            'last_payment_reference' => $paymentReference,
            'last_discount_amount' => round($discountAmount, 2),
            'meta' => array_merge(is_array($existingState?->meta) ? $existingState->meta : [], $meta, [
                'last_discount_amount' => round($discountAmount, 2),
            ]),
        ]);

        $coupon->forceFill([
            'usage_count' => (int) $coupon->usage_count + 1,
        ])->save();
    }

    private function computeDiscount(BenefitCoupon $coupon, float $amount): float
    {
        $discount = strtolower((string) $coupon->discount_type) === 'percent'
            ? round(($amount * (float) $coupon->discount_value) / 100, 2)
            : round((float) $coupon->discount_value, 2);

        if ($coupon->max_discount !== null) {
            $discount = min($discount, (float) $coupon->max_discount);
        }

        return round(min(max($discount, 0), $amount), 2);
    }

    private function validateCouponUsage(
        User $user,
        BenefitCoupon $coupon,
        float $amount,
        string $currency,
    ): array {
        $state = $this->findState($user, $coupon);

        if (! $coupon->isAvailable()) {
            throw ValidationException::withMessages([
                'coupon' => ['This coupon is not active right now.'],
            ]);
        }

        $perUserLimit = $coupon->usage_limit_per_user;
        if ($perUserLimit !== null && $perUserLimit > 0 && (int) ($state?->redeem_count ?? 0) >= $perUserLimit) {
            throw ValidationException::withMessages([
                'coupon' => ['You have already used this coupon the maximum number of times.'],
            ]);
        }

        if ($amount < (float) $coupon->min_amount) {
            throw ValidationException::withMessages([
                'amount' => [
                    sprintf(
                        'Minimum spend for this coupon is %.2f %s.',
                        round((float) $coupon->min_amount, 2),
                        $currency,
                    ),
                ],
            ]);
        }

        $discount = $this->computeDiscount($coupon, $amount);
        if ($discount <= 0) {
            throw ValidationException::withMessages([
                'coupon' => ['This coupon is not valid for the current payment amount.'],
            ]);
        }

        return [$this->serializeCoupon($user, $coupon, true), $discount];
    }

    private function serializeCoupon(User $user, BenefitCoupon $coupon, bool $withDetails = false): array
    {
        $state = $this->findState($user, $coupon);
        $status = $this->statusFor($coupon, $state);
        $code = strtoupper((string) $coupon->coupon_code);
        $reward = $this->rewardText($coupon);
        $minSpend = sprintf('Min spend: %.2f', (float) $coupon->min_amount);

        $payload = [
            'id' => (string) $coupon->id,
            'code' => $code,
            'coupon_code' => $code,
            'title' => (string) ($coupon->title ?: 'Coupon'),
            'subtitle' => (string) ($coupon->description ?: 'Use this coupon on eligible wallet payments.'),
            'description' => (string) ($coupon->description ?: 'Use this coupon on eligible wallet payments.'),
            'badge' => (string) ($coupon->badge ?: 'Coupon'),
            'category' => (string) ($coupon->category ?: 'General'),
            'reward' => $reward,
            'reward_text' => $reward,
            'channel' => (string) ($coupon->channel ?: 'Wallet payment'),
            'partner_name' => (string) ($coupon->partner_name ?: 'NyZen'),
            'discount_type' => (string) $coupon->discount_type,
            'coupon_discount' => round((float) $coupon->discount_value, 2),
            'min_amount' => round((float) $coupon->min_amount, 2),
            'minSpend' => $minSpend,
            'max_discount' => $coupon->max_discount !== null ? round((float) $coupon->max_discount, 2) : null,
            'status' => $status,
            'expires' => $this->expiresText($coupon),
            'saved' => (bool) ($state?->is_saved ?? false),
            'saved_at' => optional($state?->saved_at)?->toIso8601String(),
            'redeem_count' => (int) ($state?->redeem_count ?? 0),
            'redeemed_at' => optional($state?->redeemed_at)?->toIso8601String(),
            'last_payment_reference' => $state?->last_payment_reference,
            'last_discount_amount' => $state?->last_discount_amount !== null ? round((float) $state->last_discount_amount, 2) : null,
            'can_use' => $this->canUse($coupon, $state),
            'is_featured' => (bool) $coupon->is_featured,
            'color' => (string) ($coupon->color ?: '#6A38C2'),
            'usage_limit_per_user' => $coupon->usage_limit_per_user,
        ];

        if ($withDetails) {
            $payload['terms'] = (string) ($coupon->terms ?: 'Valid on eligible NyZen wallet payments. One coupon can be used only when minimum spend is met.');
            $payload['how_to_use'] = [
                'Choose this coupon before confirming your payment.',
                'Enter an eligible payment amount and review the discount.',
                'Complete the payment to apply savings instantly.',
            ];
        }

        return $payload;
    }

    private function findState(User $user, BenefitCoupon $coupon): ?BenefitCouponUserState
    {
        if ($coupon->relationLoaded('userStates')) {
            $loaded = $coupon->getRelation('userStates');
            if ($loaded instanceof \Illuminate\Support\Collection) {
                $state = $loaded->first();

                return $state instanceof BenefitCouponUserState ? $state : null;
            }
        }

        return BenefitCouponUserState::query()
            ->where('user_id', $user->id)
            ->where('benefit_coupon_id', $coupon->id)
            ->first();
    }

    private function upsertState(User $user, BenefitCoupon $coupon, array $attributes): BenefitCouponUserState
    {
        $state = BenefitCouponUserState::query()->firstOrNew([
            'user_id' => $user->id,
            'benefit_coupon_id' => $coupon->id,
        ]);

        foreach ($attributes as $key => $value) {
            $state->{$key} = $value;
        }

        $state->save();

        return $state;
    }

    private function canUse(BenefitCoupon $coupon, ?BenefitCouponUserState $state): bool
    {
        if (! $coupon->isAvailable()) {
            return false;
        }

        $perUserLimit = $coupon->usage_limit_per_user;
        if ($perUserLimit !== null && $perUserLimit > 0 && (int) ($state?->redeem_count ?? 0) >= $perUserLimit) {
            return false;
        }

        return true;
    }

    private function statusFor(BenefitCoupon $coupon, ?BenefitCouponUserState $state): string
    {
        if (! $coupon->isAvailable()) {
            return 'Expired';
        }

        if ($this->isExpiringSoon($coupon)) {
            return 'Expiring';
        }

        if (! $this->canUse($coupon, $state) && (int) ($state?->redeem_count ?? 0) > 0) {
            return 'Used';
        }

        return 'Active';
    }

    private function isExpiringSoon(BenefitCoupon $coupon): bool
    {
        return $coupon->ends_at instanceof Carbon
            && $coupon->ends_at->isFuture()
            && now()->diffInHours($coupon->ends_at, false) <= 72;
    }

    private function rewardText(BenefitCoupon $coupon): string
    {
        if (trim((string) $coupon->reward_text) !== '') {
            return (string) $coupon->reward_text;
        }

        if (strtolower((string) $coupon->discount_type) === 'percent') {
            return sprintf('Save up to %s%%', rtrim(rtrim(number_format((float) $coupon->discount_value, 2, '.', ''), '0'), '.'));
        }

        return sprintf('Save %.2f instantly', (float) $coupon->discount_value);
    }

    private function expiresText(BenefitCoupon $coupon): string
    {
        if (! $coupon->ends_at instanceof Carbon) {
            return 'Available now';
        }

        if ($coupon->ends_at->isPast()) {
            return sprintf('Expired %s', $coupon->ends_at->diffForHumans());
        }

        return sprintf('Expires %s', $coupon->ends_at->diffForHumans());
    }

    private function matchesFilters(array $coupon, array $filters): bool
    {
        $status = strtolower(trim((string) ($filters['status'] ?? '')));
        if ($status !== '' && strtolower((string) $coupon['status']) !== $status) {
            return false;
        }

        $category = strtolower(trim((string) ($filters['category'] ?? '')));
        if ($category !== '' && strtolower((string) $coupon['category']) !== $category) {
            return false;
        }

        if (array_key_exists('saved', $filters) && (bool) $filters['saved'] !== (bool) $coupon['saved']) {
            return false;
        }

        if (array_key_exists('can_use', $filters) && (bool) $filters['can_use'] !== (bool) $coupon['can_use']) {
            return false;
        }

        if (array_key_exists('used', $filters) && (bool) $filters['used'] !== ((int) $coupon['redeem_count'] > 0)) {
            return false;
        }

        $search = strtolower(trim((string) ($filters['search'] ?? '')));
        if ($search !== '') {
            $haystack = implode(' ', array_filter([
                (string) $coupon['title'],
                (string) $coupon['subtitle'],
                (string) $coupon['code'],
                (string) $coupon['reward'],
                (string) $coupon['category'],
                (string) $coupon['partner_name'],
            ]));

            if (! str_contains(strtolower($haystack), $search)) {
                return false;
            }
        }

        return true;
    }

    private function buildSummary(array $coupons): array
    {
        $saved = 0;
        $used = 0;
        $active = 0;
        $expiring = 0;
        $expired = 0;
        $ready = 0;

        foreach ($coupons as $coupon) {
            if (! empty($coupon['saved'])) {
                $saved++;
            }
            if ((int) ($coupon['redeem_count'] ?? 0) > 0) {
                $used++;
            }
            if (($coupon['status'] ?? '') === 'Active') {
                $active++;
            }
            if (($coupon['status'] ?? '') === 'Expiring') {
                $expiring++;
            }
            if (($coupon['status'] ?? '') === 'Expired') {
                $expired++;
            }
            if (! empty($coupon['can_use'])) {
                $ready++;
            }
        }

        return [
            'all' => count($coupons),
            'active' => $active,
            'expiring' => $expiring,
            'expired' => $expired,
            'saved' => $saved,
            'used' => $used,
            'ready_to_use' => $ready,
        ];
    }

    private function buildRecentActivity(User $user): array
    {
        return BenefitCouponUserState::query()
            ->with('coupon')
            ->where('user_id', $user->id)
            ->orderByDesc('updated_at')
            ->limit(6)
            ->get()
            ->map(function (BenefitCouponUserState $state): ?array {
                $coupon = $state->coupon;
                if (! $coupon instanceof BenefitCoupon) {
                    return null;
                }

                if ($state->redeemed_at) {
                    return [
                        'type' => 'redeemed',
                        'title' => (string) ($coupon->title ?: $coupon->coupon_code),
                        'message' => sprintf(
                            'Used %s on payment %s',
                            $coupon->coupon_code,
                            $state->last_payment_reference ?: 'transaction',
                        ),
                        'timestamp' => $state->redeemed_at->toIso8601String(),
                        'relative_time' => $state->redeemed_at->diffForHumans(),
                        'coupon_id' => (string) $coupon->id,
                        'color' => (string) ($coupon->color ?: '#6A38C2'),
                    ];
                }

                if ($state->saved_at) {
                    return [
                        'type' => 'saved',
                        'title' => (string) ($coupon->title ?: $coupon->coupon_code),
                        'message' => sprintf('Saved coupon %s for later use', $coupon->coupon_code),
                        'timestamp' => $state->saved_at->toIso8601String(),
                        'relative_time' => $state->saved_at->diffForHumans(),
                        'coupon_id' => (string) $coupon->id,
                        'color' => (string) ($coupon->color ?: '#6A38C2'),
                    ];
                }

                return null;
            })
            ->filter()
            ->values()
            ->all();
    }
}
