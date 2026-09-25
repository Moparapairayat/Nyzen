<?php

namespace App\Support;

use App\Models\User;
use App\Services\WalletCurrencyService;
use App\Services\WalletFlowService;
use Illuminate\Validation\ValidationException;

/**
 * Closing an account, from the app or from the web. An account holding money, or with a
 * transfer still on its way, is not closed: the money would be stranded.
 */
final class AccountClosure
{
    public function __construct(
        private readonly WalletFlowService $wallets,
        private readonly WalletCurrencyService $currencies,
    ) {}

    /**
     * @throws ValidationException when money or a transfer in flight keeps the account open.
     */
    public function close(User $user, ?string $reason, string $channel): void
    {
        foreach ($this->currencies->supportedWalletCodes() as $currency) {
            $wallet = $user->wallets()->where('currency', $currency)->first();
            if ($wallet !== null && $this->wallets->displayBalance($wallet, $currency) > 0) {
                throw ValidationException::withMessages([
                    'account' => ['Your balance is not empty. Move or withdraw your money, then close the account.'],
                ]);
            }
        }

        $inFlight = $user->transactions()
            ->whereIn('type', ['bank_transfer', 'mfs'])
            ->whereIn('status', ['pending', 'pending_review', 'processing'])
            ->exists();
        if ($inFlight) {
            throw ValidationException::withMessages([
                'account' => ['A transfer is still on its way. Close the account once it has arrived.'],
            ]);
        }

        $user->forceFill([
            'account_status' => 'disabled',
            'account_closed_at' => now(),
            'account_closure_reason' => trim(($reason ?? '').' ['.$channel.']'),
        ])->save();
        Sessions::revokeAll($user);
    }
}
