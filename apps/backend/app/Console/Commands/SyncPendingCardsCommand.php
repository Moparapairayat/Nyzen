<?php

namespace App\Console\Commands;

use App\Http\Controllers\Api\VirtualCardController;
use App\Models\StrowalletCardholder;
use App\Models\User;
use App\Models\VirtualCard;
use App\Models\VirtualCardTransaction;
use App\Services\CardProfileException;
use App\Services\StrowalletCardholderService;
use App\Services\StrowalletVirtualCardService;
use App\Services\UserNotificationService;
use Illuminate\Console\Command;

/**
 * What the card partner decides later, looked for without waiting on its webhook: card KYC that
 * was being checked, cards still being made, and card top-ups and withdrawals the card partner
 * hasn't confirmed yet.
 */
class SyncPendingCardsCommand extends Command
{
    protected $signature = 'cards:sync-pending';

    protected $description = 'Check card KYC still in review and card withdrawals still pending, and settle what has finished.';

    public function handle(
        StrowalletCardholderService $cardholders,
        StrowalletVirtualCardService $strowallet,
        UserNotificationService $notifications,
    ): int {
        $approved = 0;
        $pendingKyc = StrowalletCardholder::query()
            ->where('status', StrowalletCardholder::PENDING)
            ->where(fn ($q) => $q->whereNull('kyc_checked_at')->orWhere('kyc_checked_at', '<', now()->subMinutes(5)))
            ->limit(200)
            ->get();
        foreach ($pendingKyc as $record) {
            try {
                $cardholders->refreshZiiroKyc($record);
            } catch (CardProfileException $exception) {
                if ($exception->reasonCode === CardProfileException::KYC_REJECTED && ($user = User::query()->find($record->user_id))) {
                    $notifications->notify($user, 'Card profile not approved', 'Our card partner couldn’t verify your details. Check your card profile answers and try again.',
                        ['category' => 'cards', 'type' => 'card_kyc_rejected'], ['category' => 'cards', 'type' => 'card_kyc_rejected']);
                }

                continue;
            } catch (\Throwable $exception) {
                // One customer failing (the card partner not answering) doesn't stop the rest.
                report($exception);

                continue;
            }
            $approved++;
            if ($user = User::query()->find($record->user_id)) {
                $notifications->notify($user, 'You can order your card', 'Our card partner approved your details. Your card is one tap away.',
                    ['category' => 'cards', 'type' => 'card_kyc_approved'], ['category' => 'cards', 'type' => 'card_kyc_approved']);
            }
        }

        $controller = app(VirtualCardController::class);
        $cards = VirtualCard::query()
            ->whereIn('id', VirtualCardTransaction::query()->whereIn('type', ['withdraw', 'top_up'])->where('status', 'pending')->select('virtual_card_id'))
            ->limit(200)
            ->get();
        foreach ($cards as $card) {
            try {
                $controller->settlePendingWithdrawals($card, $strowallet);
                $controller->settlePendingTopUps($card, $strowallet);
            } catch (\Throwable $exception) {
                report($exception);
            }
        }

        // Cards still being made: announced when ready, paid back if the card partner couldn't.
        $making = VirtualCard::query()
            ->whereIn('status', ['processing', 'pending'])
            ->where('created_at', '<', now()->subMinutes(2))
            ->limit(200)
            ->get();
        foreach ($making as $card) {
            try {
                $controller->settleNewCard($card, $strowallet);
            } catch (\Throwable $exception) {
                report($exception);
            }
        }

        $this->info("Card KYC approved: {$approved}. Cards with pending top-ups or withdrawals checked: {$cards->count()}. Cards being made checked: {$making->count()}.");

        return self::SUCCESS;
    }
}
