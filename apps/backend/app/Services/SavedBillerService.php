<?php

namespace App\Services;

use App\Models\SavedBiller;
use App\Models\User;

/**
 * Billers a person has paid, so they can pay them again in one tap and remove the ones
 * they no longer need. Account numbers are kept encrypted and only shown to their owner.
 */
class SavedBillerService
{
    public function __construct(private readonly PiiProtectionService $pii) {}

    /**
     * Saves a biller after a payment, or refreshes it if this account was paid before.
     *
     * @param  array<string, mixed>  $biller
     */
    public function remember(
        User $user,
        string $category,
        array $biller,
        string $accountNumber,
        ?string $customerName,
        float $amount,
    ): SavedBiller {
        $identifier = $this->pii->identifier('account_number', $accountNumber);
        $billerId = (string) ($biller['id'] ?? '');

        $saved = SavedBiller::query()->firstOrNew([
            'user_id' => $user->id,
            'biller_id' => $billerId,
            'account_number_hash' => $identifier['account_number_hash'],
        ]);

        $saved->fill([
            'category' => $category,
            'biller_name' => (string) ($biller['name'] ?? $billerId),
            'account_number_encrypted' => $identifier['account_number_encrypted'],
            'account_number_last4' => $identifier['account_number_last4'],
            'last_amount' => round($amount, 2),
            'last_paid_at' => now(),
        ]);
        if ($customerName !== null && trim($customerName) !== '') {
            $saved->customer_name = trim($customerName);
        }
        $saved->save();

        return $saved;
    }

    /**
     * The person's saved billers, most recently paid first.
     *
     * @return list<array<string, mixed>>
     */
    public function listFor(User $user): array
    {
        return SavedBiller::query()
            ->where('user_id', $user->id)
            ->orderByDesc('last_paid_at')
            ->orderByDesc('id')
            ->get()
            ->map(fn (SavedBiller $saved): array => [
                'id' => $saved->id,
                'category' => $saved->category,
                'biller_id' => $saved->biller_id,
                'biller_name' => $saved->biller_name,
                'account_number' => $this->pii->reveal($saved->account_number_encrypted),
                'account_last4' => $saved->account_number_last4,
                'customer_name' => $saved->customer_name,
                'nickname' => $saved->nickname,
                'last_amount' => $saved->last_amount !== null ? (float) $saved->last_amount : null,
                'last_paid_at' => $saved->last_paid_at?->toIso8601String(),
            ])
            ->values()
            ->all();
    }

    /**
     * Removes some of the person's saved billers; ids that aren't theirs are ignored.
     *
     * @param  list<int>  $ids
     */
    public function delete(User $user, array $ids): int
    {
        return SavedBiller::query()
            ->where('user_id', $user->id)
            ->whereIn('id', $ids)
            ->delete();
    }
}
