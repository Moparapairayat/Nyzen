<?php

namespace App\Filament\Widgets;

use App\Models\KycSubmission;
use App\Models\MfsTransfer;
use App\Models\SupportTicket;
use App\Models\Transaction;
use App\Models\UsdtDeposit;
use App\Models\VirtualCardTransaction;
use App\Services\ManualPayoutService;
use App\Support\AdminAudit;
use Filament\Support\Icons\Heroicon;
use Filament\Widgets\StatsOverviewWidget;
use Filament\Widgets\StatsOverviewWidget\Stat;

/**
 * Actionable operational queues: pending verification, funding checks, and transfers.
 */
class OperationalQueueWidget extends StatsOverviewWidget
{
    protected static ?int $sort = 2;

    protected int|string|array $columnSpan = 'full';

    protected ?string $pollingInterval = '30s';

    public static function canView(): bool
    {
        return AdminAudit::may('money.queues')
            || AdminAudit::may('tickets.view')
            || AdminAudit::may('kyc.view');
    }

    protected function getStats(): array
    {
        $stats = [];

        if (AdminAudit::may('kyc.view')) {
            $kycWaiting = KycSubmission::query()
                ->whereIn('status', ['pending', 'in_review', 'submitted', 'processing', 'escalated'])
                ->count();

            $stats[] = Stat::make('Identity Verifications', (string) $kycWaiting)
                ->description($kycWaiting > 0 ? "{$kycWaiting} checks awaiting review" : 'All KYC verifications clear')
                ->descriptionIcon(Heroicon::OutlinedIdentification)
                ->url('/admin/identity-checks')
                ->color($kycWaiting > 0 ? 'warning' : 'success');
        }

        if (AdminAudit::may('money.queues')) {
            $usdtHeld = UsdtDeposit::query()->where('status', UsdtDeposit::HELD)->count();
            $cardReviews = VirtualCardTransaction::query()
                ->whereIn('type', ['top_up', 'withdraw'])
                ->where('status', 'review')
                ->whereNull('meta->provider_row')
                ->count();

            $mfsWaiting = MfsTransfer::query()
                ->whereIn('status', ['pending', 'pending_review', 'processing'])
                ->count();

            $payoutsWaiting = Transaction::query()
                ->whereIn('type', array_keys(ManualPayoutService::TYPES))
                ->where('direction', 'debit')
                ->whereIn('status', ['pending', 'pending_review', 'processing'])
                ->count();

            $totalTransfers = $mfsWaiting + $payoutsWaiting;

            $stats[] = Stat::make('USDT Deposits', (string) $usdtHeld)
                ->description($usdtHeld > 0 ? "{$usdtHeld} deposits awaiting credit" : 'All crypto deposits processed')
                ->descriptionIcon(Heroicon::OutlinedCurrencyDollar)
                ->url('/admin/usdt-deposits')
                ->color($usdtHeld > 0 ? 'warning' : 'success');

            $stats[] = Stat::make('Card Authorizations', (string) $cardReviews)
                ->description($cardReviews > 0 ? "{$cardReviews} card checks in review" : 'All card requests approved')
                ->descriptionIcon(Heroicon::OutlinedCreditCard)
                ->url('/admin/card-checks')
                ->color($cardReviews > 0 ? 'danger' : 'success');

            $stats[] = Stat::make('Pending Disbursements', (string) $totalTransfers)
                ->description($totalTransfers > 0 ? "{$totalTransfers} MFS & bank payouts pending" : 'All payouts dispatched')
                ->descriptionIcon(Heroicon::OutlinedPaperAirplane)
                ->url('/admin/payouts')
                ->color($totalTransfers > 0 ? 'warning' : 'success');
        }

        if (AdminAudit::may('tickets.view')) {
            $openTickets = SupportTicket::query()->where('status', 'OPEN')->count();

            $stats[] = Stat::make('Support Tickets', (string) $openTickets)
                ->description($openTickets > 0 ? "{$openTickets} customer tickets open" : 'Inbox zero: all tickets resolved')
                ->descriptionIcon(Heroicon::OutlinedChatBubbleLeftRight)
                ->url('/admin/tickets')
                ->color($openTickets > 0 ? 'warning' : 'success');
        }

        return $stats;
    }
}
