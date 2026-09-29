<?php

namespace App\Services;

use App\Models\RewardEvent;
use App\Models\ServiceCatalogItem;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class RewardService
{
    private const REWARD_MODULE = 'rewards';

    private const EARN_EXPIRY_DAYS = 365;

    public function __construct(
        private readonly WalletFlowService $walletFlow,
    ) {}

    public function overviewForUser(User $user): array
    {
        $this->syncUserRewards($user);

        $summary = $this->buildSummary($user);

        return [
            'summary' => $summary,
            'recent' => $this->recentEvents($user),
            'ways_to_earn' => $this->waysToEarn($user),
        ];
    }

    public function historyForUser(User $user): array
    {
        $this->syncUserRewards($user);

        return [
            'histories' => RewardEvent::query()
                ->where('user_id', $user->id)
                ->latest('id')
                ->limit(100)
                ->get()
                ->map(fn (RewardEvent $event): array => $this->serializeHistoryEvent($event))
                ->values()
                ->all(),
        ];
    }

    public function redeemCatalogForUser(User $user): array
    {
        $this->syncUserRewards($user);

        $summary = $this->buildSummary($user);
        $activeCurrency = strtoupper($this->walletFlow->resolveCurrency($user));
        $ratePerPoint = round(
            $this->walletFlow->convertAmount(0.01, 'USD', $activeCurrency),
            4,
        );
        $options = $this->redeemOptions($activeCurrency)
            ->map(function (ServiceCatalogItem $item) use ($summary, $activeCurrency): array {
                $meta = is_array($item->meta) ? $item->meta : [];
                $points = (int) ($meta['points'] ?? 0);
                $cashValue = (float) ($meta['cash_value'] ?? 0);

                return [
                    'id' => (string) $item->id,
                    'title' => (string) $item->title,
                    'subtitle' => (string) ($item->subtitle ?: 'Wallet cashback'),
                    'points' => $points,
                    'value' => sprintf('%.2f %s', $cashValue, strtoupper($activeCurrency)),
                    'eligible' => $summary['available_points'] >= $points,
                ];
            })
            ->values()
            ->all();

        $available = $summary['available_points'];

        return [
            'available_points' => $available,
            'currency' => $activeCurrency,
            'rate' => $ratePerPoint,
            'rate_per_point' => $ratePerPoint,
            'rate_per_100_points' => round($ratePerPoint * 100, 2),
            'rate_label' => sprintf('100 points = %.2f %s', round($ratePerPoint * 100, 2), $activeCurrency),
            'policy' => [
                'can_redeem' => $available >= 100,
                'blocked_reason' => $available >= 100 ? null : 'You need at least 100 points to redeem rewards.',
                'min_points_per_redeem' => 100,
                'max_points_per_redeem' => 5000,
                'daily_remaining_points' => max(0, 10000 - $this->dailyRedeemedPoints($user)),
            ],
            'options' => $options,
        ];
    }

    public function redeemPointsForUser(User $user, array $payload): array
    {
        $this->syncUserRewards($user);

        $points = (int) ($payload['points'] ?? 0);
        if ($points < 100) {
            throw ValidationException::withMessages([
                'points' => ['Minimum redeem points is 100.'],
            ]);
        }

        $catalog = $this->redeemCatalogForUser($user);
        $dailyRemaining = (int) data_get($catalog, 'policy.daily_remaining_points', 0);
        $available = (int) ($catalog['available_points'] ?? 0);

        if ($points > $available) {
            throw ValidationException::withMessages([
                'points' => ['Insufficient reward points.'],
            ]);
        }

        if ($points > $dailyRemaining) {
            throw ValidationException::withMessages([
                'points' => ['Daily redemption limit reached.'],
            ]);
        }

        $option = null;
        if (! empty($payload['option_id'])) {
            $option = $this->redeemOptions($this->walletFlow->resolveCurrency($user))
                ->first(fn (ServiceCatalogItem $item): bool => (string) $item->id === (string) $payload['option_id']);
            if ($option instanceof ServiceCatalogItem) {
                $expectedPoints = (int) data_get($option->meta, 'points', 0);
                if ($expectedPoints > 0 && $points !== $expectedPoints) {
                    throw ValidationException::withMessages([
                        'points' => ['Points value does not match the selected reward option.'],
                    ]);
                }
            }
        }

        return DB::transaction(function () use ($user, $points, $payload, $option): array {
            $wallet = $this->walletFlow->walletFor($user);
            $walletCurrency = $this->walletFlow->resolveCurrency($user, (string) $wallet->currency);
            $cashValue = $this->pointsToCashValue($points, $walletCurrency, $option);

            $this->consumePoints($user, $points, [
                'option_id' => $option?->id,
                'option_title' => $option?->title ?? ($payload['option_title'] ?? 'Wallet cashback'),
                'cash_value' => $cashValue,
                'currency' => $walletCurrency,
            ]);

            $transaction = $this->walletFlow->record(
                $user,
                $wallet,
                'rewards_cashback',
                'credit',
                $cashValue,
                0,
                $cashValue,
                (string) ($option?->title ?? $payload['option_title'] ?? 'Rewards cashback'),
                [
                    'reward_points_redeemed' => $points,
                    'reward_option_id' => $option?->id,
                    'reward_option_title' => $option?->title ?? ($payload['option_title'] ?? 'Wallet cashback'),
                ],
                'success',
            );

            $summary = $this->buildSummary($user->fresh());

            return [
                'redeemed' => true,
                'points' => $points,
                'cash_value' => $cashValue,
                'currency' => strtoupper($walletCurrency),
                'option_id' => $option?->id,
                'option_title' => $option?->title ?? ($payload['option_title'] ?? 'Wallet cashback'),
                'transaction_reference' => $transaction->tx_ref,
                'available_points' => $summary['available_points'],
            ];
        });
    }

    public function earnDataForUser(User $user): array
    {
        $this->syncUserRewards($user);

        $missions = $this->missionPayload($user);
        $boosts = $this->boostedPartners();
        $progress = 0;
        if ($missions !== []) {
            $progress = (int) round(collect($missions)->avg(fn (array $mission): float => (float) $mission['progress']) * 100);
        }

        return [
            'missions' => $missions,
            'boosts' => $boosts,
            'total_progress' => $progress,
        ];
    }

    private function syncUserRewards(User $user): void
    {
        DB::transaction(function () use ($user): void {
            $this->syncTransactionEarnEvents($user);
            $this->syncMissionEvents($user);
            $this->expireEarnedPoints($user);
        });
    }

    private function syncTransactionEarnEvents(User $user): void
    {
        $transactions = Transaction::query()
            ->where('user_id', $user->id)
            ->whereIn('status', ['success', 'completed', 'confirmed'])
            ->whereNotIn('type', ['rewards_redeem', 'rewards_cashback', 'transfer_receive', 'make_payment_received'])
            ->latest('id')
            ->get();

        foreach ($transactions as $transaction) {
            $rule = $this->transactionRewardRule((string) $transaction->type);
            if ($rule === null) {
                continue;
            }

            $exists = RewardEvent::query()
                ->where('user_id', $user->id)
                ->where('source_type', 'transaction')
                ->where('source_reference', $transaction->tx_ref)
                ->exists();

            if ($exists) {
                continue;
            }

            $points = $this->computeTransactionPoints($user, $transaction, $rule);
            if ($points <= 0) {
                continue;
            }

            RewardEvent::query()->create([
                'user_id' => $user->id,
                'transaction_id' => $transaction->id,
                'event_type' => 'earn',
                'source_type' => 'transaction',
                'source_reference' => $transaction->tx_ref,
                'title' => (string) $rule['title'],
                'subtitle' => $this->transactionSubtitle($transaction),
                'points' => $points,
                'remaining_points' => $points,
                'status' => 'active',
                'expires_at' => now()->addDays(self::EARN_EXPIRY_DAYS),
                'meta' => [
                    'transaction_type' => $transaction->type,
                    'transaction_reference' => $transaction->tx_ref,
                    'rule' => $rule['code'],
                ],
                'created_at' => $transaction->created_at ?? now(),
                'updated_at' => $transaction->created_at ?? now(),
            ]);
        }
    }

    private function syncMissionEvents(User $user): void
    {
        if ($this->isProfileComplete($user)) {
            $this->createMissionEventOnce(
                $user,
                'profile-complete',
                'Profile Complete Bonus',
                'You completed your NyZen profile and unlocked bonus points.',
                100,
            );
        }

        $successfulTransfers = Transaction::query()
            ->where('user_id', $user->id)
            ->where('type', 'transfer')
            ->whereIn('status', ['success', 'completed', 'confirmed'])
            ->count();

        if ($successfulTransfers >= 1) {
            $this->createMissionEventOnce(
                $user,
                'first-transfer',
                'First Transfer Bonus',
                'You completed your first successful money transfer.',
                50,
            );
        }

        $successfulBills = Transaction::query()
            ->where('user_id', $user->id)
            ->whereIn('type', ['bill_pay', 'utility_bill'])
            ->whereIn('status', ['success', 'completed', 'confirmed'])
            ->count();

        if ($successfulBills >= 3) {
            $this->createMissionEventOnce(
                $user,
                'three-bills',
                'Bill Pay Streak Bonus',
                'You successfully completed three bill payments.',
                120,
            );
        }

        $successfulPayments = Transaction::query()
            ->where('user_id', $user->id)
            ->whereIn('type', ['payment', 'make_payment'])
            ->whereIn('status', ['success', 'completed', 'confirmed'])
            ->count();

        if ($successfulPayments >= 5) {
            $this->createMissionEventOnce(
                $user,
                'five-payments',
                'Checkout Champion Bonus',
                'You completed five successful NyZen payments.',
                150,
            );
        }
    }

    private function expireEarnedPoints(User $user): void
    {
        $expiringLots = RewardEvent::query()
            ->where('user_id', $user->id)
            ->whereIn('event_type', ['earn', 'mission'])
            ->where('remaining_points', '>', 0)
            ->where('status', 'active')
            ->whereNotNull('expires_at')
            ->where('expires_at', '<', now())
            ->get();

        foreach ($expiringLots as $lot) {
            $remaining = (int) $lot->remaining_points;
            if ($remaining <= 0) {
                continue;
            }

            RewardEvent::query()->create([
                'user_id' => $user->id,
                'transaction_id' => null,
                'event_type' => 'expire',
                'source_type' => 'reward_lot',
                'source_reference' => (string) $lot->id,
                'title' => 'Reward points expired',
                'subtitle' => (string) ($lot->title ?: 'Unused reward points expired.'),
                'points' => -$remaining,
                'remaining_points' => 0,
                'status' => 'posted',
                'expires_at' => null,
                'meta' => [
                    'expired_from_event_id' => $lot->id,
                ],
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            $lot->forceFill([
                'remaining_points' => 0,
                'status' => 'expired',
            ])->save();
        }
    }

    private function buildSummary(User $user): array
    {
        $lots = RewardEvent::query()
            ->where('user_id', $user->id)
            ->whereIn('event_type', ['earn', 'mission'])
            ->get();

        $available = (int) $lots->sum(fn (RewardEvent $event): int => max(0, (int) $event->remaining_points));
        $earnedLifetime = (int) $lots->sum('points');
        $redeemedLifetime = (int) abs(
            (int) RewardEvent::query()
                ->where('user_id', $user->id)
                ->where('event_type', 'redeem')
                ->sum('points'),
        );
        $thisMonth = (int) RewardEvent::query()
            ->where('user_id', $user->id)
            ->whereIn('event_type', ['earn', 'mission'])
            ->where('created_at', '>=', now()->startOfMonth())
            ->sum('points');
        $expiring = (int) $lots->sum(function (RewardEvent $event): int {
            if (! $event->expires_at instanceof Carbon) {
                return 0;
            }

            if ($event->remaining_points <= 0) {
                return 0;
            }

            return now()->diffInDays($event->expires_at, false) <= 30 ? (int) $event->remaining_points : 0;
        });

        [$tier, $nextTarget] = $this->resolveTier($earnedLifetime);

        return [
            'total_points' => $available,
            'available_points' => $available,
            'points_this_month' => $thisMonth,
            'points_redeemed' => $redeemedLifetime,
            'points_expiring' => $expiring,
            'next_tier_target' => $nextTarget,
            'tier' => $tier,
        ];
    }

    private function recentEvents(User $user): array
    {
        return RewardEvent::query()
            ->where('user_id', $user->id)
            ->latest('id')
            ->limit(5)
            ->get()
            ->map(fn (RewardEvent $event): array => [
                'id' => (string) $event->id,
                'title' => (string) ($event->title ?: 'Rewards activity'),
                'subtitle' => (string) ($event->subtitle ?: ''),
                'points' => (int) $event->points,
                'type' => match ($event->event_type) {
                    'redeem' => 'redeemed',
                    'expire' => 'expired',
                    default => 'earned',
                },
            ])
            ->values()
            ->all();
    }

    private function waysToEarn(User $user): array
    {
        return collect($this->missionPayload($user))
            ->map(fn (array $mission): array => [
                'id' => $mission['id'],
                'title' => $mission['title'],
                'subtitle' => $mission['subtitle'],
                'icon' => $mission['icon'],
                'points' => (int) ($mission['points'] ?? 0),
            ])
            ->values()
            ->all();
    }

    private function missionPayload(User $user): array
    {
        $missions = collect($this->missionDefinitions());

        return $missions->map(function (array $mission) use ($user): array {
            $progress = $this->missionProgress($user, $mission);

            return [
                'id' => $mission['id'],
                'title' => $mission['title'],
                'subtitle' => sprintf('%s - %d pts', $mission['subtitle'], $mission['points']),
                'progress' => $progress,
                'icon' => $mission['icon'],
                'points' => (int) $mission['points'],
            ];
        })->values()->all();
    }

    private function boostedPartners(): array
    {
        return ServiceCatalogItem::query()
            ->where('module', self::REWARD_MODULE)
            ->where('category', 'partner')
            ->where('is_active', true)
            ->orderBy('sort_order')
            ->get()
            ->map(function (ServiceCatalogItem $item): array {
                $meta = is_array($item->meta) ? $item->meta : [];

                return [
                    'id' => (string) $item->id,
                    'title' => (string) $item->title,
                    'subtitle' => (string) ($item->subtitle ?: ($meta['subtitle'] ?? 'Bonus points available')),
                    'icon' => (string) ($meta['icon'] ?? 'sparkles-outline'),
                ];
            })
            ->values()
            ->all();
    }

    private function redeemOptions(string $activeCurrency): Collection
    {
        return ServiceCatalogItem::query()
            ->where('module', self::REWARD_MODULE)
            ->where('category', 'redeem_option')
            ->where('is_active', true)
            ->orderBy('sort_order')
            ->get()
            ->map(function (ServiceCatalogItem $item) use ($activeCurrency): ServiceCatalogItem {
                $meta = is_array($item->meta) ? $item->meta : [];
                $baseCurrency = strtoupper((string) ($meta['base_currency'] ?? 'USD'));
                $baseCashValue = (float) ($meta['base_cash_value'] ?? 0);
                $cashValue = $this->walletFlow->convertAmount($baseCashValue, $baseCurrency, strtoupper($activeCurrency));
                $meta['cash_value'] = round($cashValue, 2);
                $meta['cash_currency'] = strtoupper($activeCurrency);
                $item->setAttribute('meta', $meta);

                return $item;
            });
    }

    private function consumePoints(User $user, int $points, array $meta = []): void
    {
        $remaining = $points;

        $lots = RewardEvent::query()
            ->where('user_id', $user->id)
            ->whereIn('event_type', ['earn', 'mission'])
            ->where('remaining_points', '>', 0)
            ->orderBy('expires_at')
            ->orderBy('id')
            ->lockForUpdate()
            ->get();

        foreach ($lots as $lot) {
            if ($remaining <= 0) {
                break;
            }

            $available = (int) $lot->remaining_points;
            if ($available <= 0) {
                continue;
            }

            $consume = min($available, $remaining);
            $lot->forceFill([
                'remaining_points' => $available - $consume,
                'status' => $available - $consume > 0 ? 'active' : 'consumed',
            ])->save();
            $remaining -= $consume;
        }

        if ($remaining > 0) {
            throw ValidationException::withMessages([
                'points' => ['Not enough points are available for redemption.'],
            ]);
        }

        RewardEvent::query()->create([
            'user_id' => $user->id,
            'transaction_id' => null,
            'event_type' => 'redeem',
            'source_type' => 'redeem',
            'source_reference' => 'redeem-'.now()->timestamp.'-'.random_int(1000, 9999),
            'title' => (string) ($meta['option_title'] ?? 'Rewards redeemed'),
            'subtitle' => sprintf('Redeemed %d points for wallet cashback.', $points),
            'points' => -$points,
            'remaining_points' => 0,
            'status' => 'posted',
            'expires_at' => null,
            'meta' => $meta,
        ]);
    }

    private function pointsToCashValue(int $points, string $currency, ?ServiceCatalogItem $option = null): float
    {
        if ($option instanceof ServiceCatalogItem) {
            $meta = is_array($option->meta) ? $option->meta : [];
            if (isset($meta['cash_value'])) {
                return round((float) $meta['cash_value'], 2);
            }
        }

        $usdValue = round($points / 100, 2);

        return $this->walletFlow->convertAmount($usdValue, 'USD', strtoupper($currency));
    }

    private function dailyRedeemedPoints(User $user): int
    {
        return (int) abs((int) RewardEvent::query()
            ->where('user_id', $user->id)
            ->where('event_type', 'redeem')
            ->where('created_at', '>=', now()->startOfDay())
            ->sum('points'));
    }

    private function createMissionEventOnce(User $user, string $missionId, string $title, string $subtitle, int $points): void
    {
        $exists = RewardEvent::query()
            ->where('user_id', $user->id)
            ->where('source_type', 'mission')
            ->where('source_reference', $missionId)
            ->exists();

        if ($exists) {
            return;
        }

        RewardEvent::query()->create([
            'user_id' => $user->id,
            'transaction_id' => null,
            'event_type' => 'mission',
            'source_type' => 'mission',
            'source_reference' => $missionId,
            'title' => $title,
            'subtitle' => $subtitle,
            'points' => $points,
            'remaining_points' => $points,
            'status' => 'active',
            'expires_at' => now()->addDays(self::EARN_EXPIRY_DAYS),
            'meta' => ['mission_id' => $missionId],
        ]);
    }

    private function serializeHistoryEvent(RewardEvent $event): array
    {
        $status = match ($event->event_type) {
            'redeem' => 'Redeemed',
            'expire' => 'Expired',
            default => 'Earned',
        };

        return [
            'id' => (string) $event->id,
            'reference' => (string) ($event->source_reference ?? $event->id),
            'title' => (string) ($event->title ?: 'Rewards activity'),
            'type' => $event->event_type === 'redeem'
                ? 'rewards_redeem'
                : ($event->event_type === 'expire' ? 'rewards_expire' : 'rewards_earn'),
            'amount' => (int) $event->points,
            'points' => (int) $event->points,
            'status' => $status,
            'created_at' => optional($event->created_at)?->toIso8601String(),
            'direction' => $event->points >= 0 ? 'credit' : 'debit',
        ];
    }

    private function isProfileComplete(User $user): bool
    {
        return trim((string) $user->firstname) !== ''
            && trim((string) $user->lastname) !== ''
            && trim((string) $user->email) !== ''
            && trim((string) $user->phone) !== ''
            && trim((string) $user->address) !== ''
            && trim((string) $user->city) !== '';
    }

    private function resolveTier(int $earnedLifetime): array
    {
        if ($earnedLifetime >= 20000) {
            return ['Platinum', 30000];
        }
        if ($earnedLifetime >= 10000) {
            return ['Gold', 20000];
        }
        if ($earnedLifetime >= 5000) {
            return ['Silver', 10000];
        }

        return ['Starter', 5000];
    }

    private function transactionRewardRule(string $type): ?array
    {
        return match (strtolower(trim($type))) {
            'transfer' => ['code' => 'transfer', 'title' => 'Transfer Reward', 'multiplier' => 0.10, 'min' => 15, 'max' => 120],
            'payment', 'make_payment' => ['code' => 'payment', 'title' => 'Payment Reward', 'multiplier' => 0.08, 'min' => 10, 'max' => 80],
            'bill_pay', 'utility_bill' => ['code' => 'bill_pay', 'title' => 'Bill Pay Reward', 'multiplier' => 0.09, 'min' => 12, 'max' => 90],
            'gift_card' => ['code' => 'gift_card', 'title' => 'Gift Card Reward', 'multiplier' => 0.12, 'min' => 20, 'max' => 150],
            'donation' => ['code' => 'donation', 'title' => 'Donation Reward', 'multiplier' => 0.06, 'min' => 10, 'max' => 70],
            'airtime' => ['code' => 'airtime', 'title' => 'Airtime Reward', 'multiplier' => 0.08, 'min' => 8, 'max' => 50],
            'microfinance' => ['code' => 'microfinance', 'title' => 'Microfinance Reward', 'multiplier' => 0.08, 'min' => 12, 'max' => 80],
            'education_fee' => ['code' => 'education', 'title' => 'Education Payment Reward', 'multiplier' => 0.08, 'min' => 12, 'max' => 80],
            'mfs' => ['code' => 'mfs', 'title' => 'Wallet Transfer Reward', 'multiplier' => 0.08, 'min' => 10, 'max' => 70],
            default => null,
        };
    }

    private function computeTransactionPoints(User $user, Transaction $transaction, array $rule): int
    {
        $amount = (float) $transaction->amount;
        $currency = strtoupper((string) $transaction->currency);
        $amountBdt = $this->walletFlow->convertAmount($amount, $currency, 'BDT');
        $points = (int) floor($amountBdt * (float) $rule['multiplier'] / 10);

        return max((int) $rule['min'], min((int) $rule['max'], $points));
    }

    private function transactionSubtitle(Transaction $transaction): string
    {
        $amount = number_format((float) $transaction->amount, 2, '.', '');

        return sprintf(
            '%s - %s %s',
            (string) ($transaction->description ?: 'Eligible transaction'),
            $amount,
            strtoupper((string) $transaction->currency),
        );
    }

    private function missionDefinitions(): array
    {
        return [
            [
                'id' => 'profile-complete',
                'title' => 'Complete your profile',
                'subtitle' => 'Unlock a one-time bonus',
                'points' => 100,
                'icon' => 'person-circle-outline',
            ],
            [
                'id' => 'first-transfer',
                'title' => 'Send your first transfer',
                'subtitle' => 'Complete one successful transfer',
                'points' => 50,
                'icon' => 'swap-horizontal-outline',
            ],
            [
                'id' => 'three-bills',
                'title' => 'Pay 3 bills',
                'subtitle' => 'Complete three successful bill payments',
                'points' => 120,
                'icon' => 'receipt-outline',
            ],
            [
                'id' => 'five-payments',
                'title' => 'Finish 5 checkouts',
                'subtitle' => 'Make five successful NyZen payments',
                'points' => 150,
                'icon' => 'card-outline',
            ],
        ];
    }

    private function missionProgress(User $user, array $mission): float
    {
        return match ($mission['id']) {
            'profile-complete' => $this->isProfileComplete($user) ? 1.0 : 0.5,
            'first-transfer' => min(1, Transaction::query()
                ->where('user_id', $user->id)
                ->where('type', 'transfer')
                ->whereIn('status', ['success', 'completed', 'confirmed'])
                ->count()),
            'three-bills' => min(1, Transaction::query()
                ->where('user_id', $user->id)
                ->whereIn('type', ['bill_pay', 'utility_bill'])
                ->whereIn('status', ['success', 'completed', 'confirmed'])
                ->count() / 3),
            'five-payments' => min(1, Transaction::query()
                ->where('user_id', $user->id)
                ->whereIn('type', ['payment', 'make_payment'])
                ->whereIn('status', ['success', 'completed', 'confirmed'])
                ->count() / 5),
            default => 0,
        };
    }
}
