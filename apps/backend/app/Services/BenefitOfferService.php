<?php

namespace App\Services;

use App\Models\BenefitOffer;
use App\Models\BenefitOfferUserState;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class BenefitOfferService
{
    public function __construct(
        private readonly WalletFlowService $walletFlow,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return array{offers:list<array<string,mixed>>,meta:array<string,mixed>}
     */
    public function listForUser(User $user, array $filters = []): array
    {
        $query = BenefitOffer::query()
            ->with(['userStates' => fn ($builder) => $builder->where('user_id', $user->id)])
            ->where(function ($builder) use ($user): void {
                $builder->where('is_active', true)
                    ->orWhereHas('userStates', fn ($stateQuery) => $stateQuery->where('user_id', $user->id));
            })
            ->orderByDesc('is_featured')
            ->orderBy('sort_order')
            ->orderBy('id');

        $allOffers = $query->get()
            ->map(fn (BenefitOffer $offer): array => $this->serializeOffer($user, $offer))
            ->values();

        $offers = $allOffers
            ->filter(fn (array $offer): bool => $this->matchesFilters($offer, $filters))
            ->values();

        $limit = (int) ($filters['limit'] ?? 0);
        if ($limit > 0) {
            $offers = $offers->take($limit)->values();
        }

        return [
            'offers' => $offers->all(),
            'meta' => [
                'total' => $offers->count(),
                'summary' => $this->buildSummary($allOffers),
                'categories' => $allOffers
                    ->pluck('category')
                    ->filter(fn ($value) => is_string($value) && trim($value) !== '')
                    ->unique()
                    ->values()
                    ->all(),
            ],
            'recent_activity' => $this->buildRecentActivity($user),
        ];
    }

    /**
     * @return array{offer:array<string,mixed>}
     */
    public function detailForUser(User $user, BenefitOffer $offer): array
    {
        $offer->load(['userStates' => fn ($builder) => $builder->where('user_id', $user->id)]);

        return [
            'offer' => $this->serializeOffer($user, $offer, true),
        ];
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    public function previewForUser(User $user, BenefitOffer $offer, array $payload): array
    {
        $merchantIdentifier = trim((string) ($payload['merchant'] ?? ''));
        $amount = round((float) ($payload['amount'] ?? 0), 2);
        $currency = strtoupper((string) ($payload['currency'] ?? 'USD'));

        if ($amount <= 0) {
            throw ValidationException::withMessages([
                'amount' => ['Enter a valid payment amount.'],
            ]);
        }

        [$serializedOffer, $discount] = $this->validateOfferUsage($user, $offer, $amount, $currency, $merchantIdentifier);

        return [
            'offer' => $serializedOffer,
            'preview' => [
                'eligible' => true,
                'currency' => $currency,
                'original_amount' => $amount,
                'discount_amount' => $discount,
                'final_amount' => round(max($amount - $discount, 0), 2),
                'merchant' => $merchantIdentifier,
                'message' => $discount > 0
                    ? sprintf('This offer will save you %.2f %s on this payment.', $discount, $currency)
                    : 'This offer is available for this payment.',
            ],
        ];
    }

    /**
     * @return array{offer:array<string,mixed>}
     */
    public function saveForUser(User $user, BenefitOffer $offer, bool $saved = true): array
    {
        $state = $this->upsertState($user, $offer, [
            'is_saved' => $saved,
            'saved_at' => $saved ? now() : null,
        ]);

        $offer->setRelation('userStates', collect([$state]));

        return [
            'offer' => $this->serializeOffer($user, $offer, true),
        ];
    }

    /**
     * @return array{offer:array<string,mixed>}
     */
    public function claimForUser(User $user, BenefitOffer $offer): array
    {
        if (! $offer->isAvailable()) {
            throw ValidationException::withMessages([
                'offer' => ['This offer is no longer available to claim.'],
            ]);
        }

        $state = $this->upsertState($user, $offer, [
            'claimed_at' => now(),
            'claim_code' => $offer->offer_code ?: strtoupper(Str::random(8)),
        ]);

        $offer->setRelation('userStates', collect([$state]));

        return [
            'offer' => $this->serializeOffer($user, $offer, true),
        ];
    }

    /**
     * @return array{offer:BenefitOffer,payload:array<string,mixed>,discount_amount:float}
     */
    public function resolveOfferForPayment(User $user, int|string $offerId, string $merchantIdentifier, float $amount, string $currency): array
    {
        /** @var BenefitOffer $offer */
        $offer = BenefitOffer::query()
            ->whereKey($offerId)
            ->firstOrFail();
        $offer->load(['userStates' => fn ($builder) => $builder->where('user_id', $user->id)]);

        [$payload, $discount] = $this->validateOfferUsage(
            $user,
            $offer,
            round($amount, 2),
            strtoupper($currency),
            $merchantIdentifier,
        );

        return [
            'offer' => $offer,
            'payload' => $payload,
            'discount_amount' => $discount,
        ];
    }

    /**
     * @param  array<string, mixed>  $meta
     */
    public function markRedeemed(User $user, BenefitOffer $offer, string $paymentReference, float $discountAmount, array $meta = []): void
    {
        $existingState = $this->findState($user, $offer);

        $this->upsertState($user, $offer, [
            'redeem_count' => (int) ($existingState?->redeem_count ?? 0) + 1,
            'redeemed_at' => now(),
            'last_payment_reference' => $paymentReference,
            'meta' => array_merge(is_array($existingState?->meta) ? $existingState->meta : [], $meta, [
                'last_discount_amount' => round($discountAmount, 2),
            ]),
        ]);

        $offer->forceFill([
            'redemption_count' => (int) $offer->redemption_count + 1,
        ])->save();
    }

    private function computeDiscount(BenefitOffer $offer, float $amount, string $currency): float
    {
        $discount = round((float) $offer->discount, 2);
        if ($discount <= 0) {
            return 0.0;
        }

        $discountType = strtolower(trim((string) ($offer->discount_type ?: 'percent')));
        $maxDiscount = $offer->max_discount !== null ? round((float) $offer->max_discount, 2) : null;

        $computed = $discountType === 'fixed'
            ? $discount
            : round(($amount * $discount) / 100, 2);

        if ($maxDiscount !== null && $maxDiscount > 0) {
            $computed = min($computed, $maxDiscount);
        }

        return round(min(max($computed, 0), $amount), 2);
    }

    /**
     * @return array{0:array<string,mixed>,1:float}
     */
    private function validateOfferUsage(
        User $user,
        BenefitOffer $offer,
        float $amount,
        string $currency,
        string $merchantIdentifier,
    ): array {
        $state = $this->findState($user, $offer);

        if (! $offer->isAvailable()) {
            throw ValidationException::withMessages([
                'offer' => ['This offer is not active right now.'],
            ]);
        }

        if ($offer->claim_required && ! $state?->claimed_at) {
            throw ValidationException::withMessages([
                'offer' => ['Claim this offer before using it.'],
            ]);
        }

        $usageLimit = $offer->usage_limit_per_user;
        if ($usageLimit !== null && $usageLimit > 0 && (int) ($state?->redeem_count ?? 0) >= $usageLimit) {
            throw ValidationException::withMessages([
                'offer' => ['You have already used this offer the maximum number of times.'],
            ]);
        }

        if (! $this->matchesMerchant($offer, $merchantIdentifier)) {
            throw ValidationException::withMessages([
                'merchant' => ['This offer is not valid for the selected merchant.'],
            ]);
        }

        if ($offer->min_spend_amount !== null && (float) $offer->min_spend_amount > 0) {
            $thresholdCurrency = strtoupper((string) ($offer->min_spend_currency ?: $currency));
            $thresholdAmount = round((float) $offer->min_spend_amount, 2);
            if ($thresholdCurrency !== $currency) {
                $thresholdAmount = round(
                    $this->walletFlow->convertAmount($thresholdAmount, $thresholdCurrency, $currency),
                    2,
                );
            }

            if ($amount + 0.00001 < $thresholdAmount) {
                throw ValidationException::withMessages([
                    'amount' => [
                        sprintf(
                            'Minimum spend for this offer is %.2f %s.',
                            $thresholdAmount,
                            $currency,
                        ),
                    ],
                ]);
            }
        }

        $discount = $this->computeDiscount($offer, $amount, $currency);
        $payload = $this->serializeOffer($user, $offer, true);

        return [$payload, $discount];
    }

    private function matchesMerchant(BenefitOffer $offer, string $merchantIdentifier): bool
    {
        $normalizedInput = $this->normalizeMerchantValue($merchantIdentifier);
        $merchantIdentifierValue = $this->normalizeMerchantValue((string) $offer->merchant_identifier);
        $merchantPhoneValue = $this->normalizeMerchantValue((string) $offer->merchant_phone);

        if ($merchantIdentifierValue === '' && $merchantPhoneValue === '') {
            return true;
        }

        if ($normalizedInput === '') {
            return false;
        }

        return in_array($normalizedInput, array_filter([$merchantIdentifierValue, $merchantPhoneValue]), true);
    }

    private function normalizeMerchantValue(string $value): string
    {
        $normalized = strtolower(trim($value));
        $normalized = ltrim($normalized, '@');

        if ($normalized === '') {
            return '';
        }

        return preg_replace('/[^a-z0-9]/', '', $normalized) ?: '';
    }

    private function findState(User $user, BenefitOffer $offer): ?BenefitOfferUserState
    {
        if ($offer->relationLoaded('userStates')) {
            $loaded = $offer->getRelation('userStates');
            if ($loaded instanceof \Illuminate\Support\Collection) {
                $state = $loaded->first();

                return $state instanceof BenefitOfferUserState ? $state : null;
            }
        }

        return BenefitOfferUserState::query()
            ->where('user_id', $user->id)
            ->where('benefit_offer_id', $offer->id)
            ->first();
    }

    /**
     * @param  array<string, mixed>  $values
     */
    private function upsertState(User $user, BenefitOffer $offer, array $values): BenefitOfferUserState
    {
        return BenefitOfferUserState::query()->updateOrCreate(
            [
                'user_id' => $user->id,
                'benefit_offer_id' => $offer->id,
            ],
            $values,
        );
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeOffer(User $user, BenefitOffer $offer, bool $includeTerms = false): array
    {
        $state = $this->findState($user, $offer);
        $status = $this->resolveStatus($offer, $state);
        $expiresLabel = $this->resolveExpiryLabel($offer, $state, $status);
        $claimCode = trim((string) ($state?->claim_code ?: $offer->offer_code ?: ''));
        $merchantName = trim((string) ($offer->merchant_name ?: $offer->title));
        $rewardText = trim((string) ($offer->reward_text ?: $offer->discount_text ?: 'Special offer'));
        $channel = trim((string) ($offer->channel ?: 'In-app payment'));
        $canUse = $status !== 'redeemed' && $status !== 'expired' && (! $offer->claim_required || (bool) $state?->claimed_at);

        $payload = [
            'id' => (string) $offer->id,
            'title' => (string) $offer->title,
            'heading' => (string) $offer->title,
            'subtitle' => (string) ($offer->description ?: $rewardText),
            'sub_heading' => (string) ($offer->description ?: $rewardText),
            'description' => (string) ($offer->description ?: $rewardText),
            'badge' => (string) ($offer->badge ?: $offer->discount_text ?: 'Offer'),
            'expires' => $expiresLabel,
            'color' => (string) ($offer->color ?: '#8E44FF'),
            'category' => (string) ($offer->category ?: 'General'),
            'status' => Str::title($status),
            'minSpend' => $offer->min_spend_amount !== null && (float) $offer->min_spend_amount > 0
                ? sprintf(
                    '%s min spend',
                    $this->formatAmount((float) $offer->min_spend_amount, strtoupper((string) ($offer->min_spend_currency ?: 'USD'))),
                )
                : 'No minimum spend',
            'reward' => $rewardText,
            'channel' => $channel,
            'code' => $claimCode,
            'saved' => (bool) ($state?->is_saved ?? false),
            'saved_at' => optional($state?->saved_at)?->toIso8601String(),
            'claimed' => (bool) ($state?->claimed_at),
            'claim_required' => (bool) $offer->claim_required,
            'claim_code' => $claimCode !== '' ? $claimCode : null,
            'claimed_at' => optional($state?->claimed_at)?->toIso8601String(),
            'redeem_count' => (int) ($state?->redeem_count ?? 0),
            'redeemed_at' => optional($state?->redeemed_at)?->toIso8601String(),
            'last_payment_reference' => $state?->last_payment_reference,
            'usage_limit_per_user' => $offer->usage_limit_per_user,
            'is_featured' => (bool) $offer->is_featured,
            'can_use' => $canUse,
            'merchant' => [
                'name' => $merchantName,
                'identifier' => $offer->merchant_identifier,
                'phone' => $offer->merchant_phone,
            ],
            'image_url' => $offer->image_url,
            'discount' => (float) $offer->discount,
            'discount_text' => (string) ($offer->discount_text ?: ''),
            'discount_type' => (string) ($offer->discount_type ?: 'percent'),
            'max_discount' => $offer->max_discount !== null ? (float) $offer->max_discount : null,
            'starts_at' => optional($offer->starts_at)?->toIso8601String(),
            'ends_at' => optional($offer->ends_at)?->toIso8601String(),
        ];

        if ($includeTerms) {
            $payload['terms'] = trim((string) ($offer->terms ?: 'Offer valid for eligible NyZen wallet payments only.'));
            $payload['how_to_use'] = array_values(array_filter([
                'Open NyZen payment and select this offer.',
                $offer->claim_required ? 'Claim the offer before paying.' : null,
                'Complete the payment with your NyZen wallet.',
                'Savings will be applied automatically at confirmation.',
            ]));
        }

        return $payload;
    }

    /**
     * @param  array<string, mixed>  $offer
     * @param  array<string, mixed>  $filters
     */
    private function matchesFilters(array $offer, array $filters): bool
    {
        $status = strtolower(trim((string) ($filters['status'] ?? 'all')));
        $category = strtolower(trim((string) ($filters['category'] ?? 'all')));
        $search = strtolower(trim((string) ($filters['search'] ?? '')));
        $savedOnly = filter_var($filters['saved'] ?? false, FILTER_VALIDATE_BOOL);
        $claimedOnly = filter_var($filters['claimed'] ?? false, FILTER_VALIDATE_BOOL);
        $canUseOnly = filter_var($filters['can_use'] ?? false, FILTER_VALIDATE_BOOL);
        $featuredOnly = filter_var($filters['featured'] ?? false, FILTER_VALIDATE_BOOL);

        if ($status !== '' && $status !== 'all' && strtolower((string) $offer['status']) !== $status) {
            return false;
        }
        if ($category !== '' && $category !== 'all' && strtolower((string) $offer['category']) !== $category) {
            return false;
        }
        if ($savedOnly && ! ($offer['saved'] ?? false)) {
            return false;
        }
        if ($claimedOnly && ! ($offer['claimed'] ?? false)) {
            return false;
        }
        if ($canUseOnly && ! ($offer['can_use'] ?? false)) {
            return false;
        }
        if ($featuredOnly && ! ($offer['is_featured'] ?? false)) {
            return false;
        }
        if ($search !== '') {
            $haystack = strtolower(implode(' ', array_filter([
                (string) ($offer['title'] ?? ''),
                (string) ($offer['description'] ?? ''),
                (string) ($offer['merchant']['name'] ?? ''),
                (string) ($offer['code'] ?? ''),
                (string) ($offer['reward'] ?? ''),
            ])));

            if (! str_contains($haystack, $search)) {
                return false;
            }
        }

        return true;
    }

    /**
     * @param  \Illuminate\Support\Collection<int, array<string, mixed>>  $offers
     * @return array<string, int>
     */
    private function buildSummary($offers): array
    {
        return [
            'all' => $offers->count(),
            'active' => $offers->where('status', 'Active')->count(),
            'expiring' => $offers->where('status', 'Expiring')->count(),
            'redeemed' => $offers->where('status', 'Redeemed')->count(),
            'expired' => $offers->where('status', 'Expired')->count(),
            'saved' => $offers->where('saved', true)->count(),
            'claimed' => $offers->where('claimed', true)->count(),
            'ready_to_use' => $offers->where('can_use', true)->count(),
        ];
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function buildRecentActivity(User $user): array
    {
        $states = BenefitOfferUserState::query()
            ->with('offer')
            ->where('user_id', $user->id)
            ->latest('updated_at')
            ->limit(25)
            ->get();

        $events = collect();

        foreach ($states as $state) {
            if (! $state->offer instanceof BenefitOffer) {
                continue;
            }

            $offer = $state->offer;

            if ($state->saved_at) {
                $events->push([
                    'type' => 'saved',
                    'title' => $offer->title,
                    'message' => 'Saved to your offers',
                    'timestamp' => $state->saved_at->toIso8601String(),
                    'relative_time' => $state->saved_at->diffForHumans(),
                    'offer_id' => (string) $offer->id,
                    'color' => (string) ($offer->color ?: '#8E44FF'),
                ]);
            }

            if ($state->claimed_at) {
                $events->push([
                    'type' => 'claimed',
                    'title' => $offer->title,
                    'message' => $state->claim_code
                        ? sprintf('Claimed code %s', $state->claim_code)
                        : 'Claimed and ready to use',
                    'timestamp' => $state->claimed_at->toIso8601String(),
                    'relative_time' => $state->claimed_at->diffForHumans(),
                    'offer_id' => (string) $offer->id,
                    'color' => (string) ($offer->color ?: '#8E44FF'),
                ]);
            }

            if ($state->redeemed_at) {
                $events->push([
                    'type' => 'redeemed',
                    'title' => $offer->title,
                    'message' => $state->last_payment_reference
                        ? sprintf('Used on payment %s', $state->last_payment_reference)
                        : 'Redeemed successfully',
                    'timestamp' => $state->redeemed_at->toIso8601String(),
                    'relative_time' => $state->redeemed_at->diffForHumans(),
                    'offer_id' => (string) $offer->id,
                    'color' => (string) ($offer->color ?: '#8E44FF'),
                ]);
            }
        }

        return $events
            ->sortByDesc('timestamp')
            ->take(8)
            ->values()
            ->all();
    }

    private function resolveStatus(BenefitOffer $offer, ?BenefitOfferUserState $state): string
    {
        if ($offer->ends_at && $offer->ends_at->isPast()) {
            return 'expired';
        }

        $usageLimit = $offer->usage_limit_per_user;
        if ($usageLimit !== null && $usageLimit > 0 && (int) ($state?->redeem_count ?? 0) >= $usageLimit) {
            return 'redeemed';
        }

        if ($offer->ends_at && $offer->ends_at->lessThanOrEqualTo(now()->addDays(3))) {
            return 'expiring';
        }

        return 'active';
    }

    private function resolveExpiryLabel(BenefitOffer $offer, ?BenefitOfferUserState $state, string $status): string
    {
        if ($status === 'redeemed' && $state?->redeemed_at) {
            return 'Used '.$state->redeemed_at->diffForHumans();
        }

        if ($offer->ends_at instanceof Carbon) {
            if ($offer->ends_at->isPast()) {
                return 'Expired';
            }

            return 'Ends '.$offer->ends_at->diffForHumans();
        }

        return 'Available now';
    }

    private function formatAmount(float $amount, string $currency): string
    {
        return sprintf('%s %.2f', $currency, round($amount, 2));
    }
}
