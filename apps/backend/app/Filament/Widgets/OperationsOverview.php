<?php

namespace App\Filament\Widgets;

use App\Models\KycSubmission;
use App\Models\MfsTransfer;
use App\Models\SupportTicket;
use App\Models\Transaction;
use App\Models\UsdtDeposit;
use App\Models\User;
use App\Models\VirtualCardTransaction;
use App\Services\ManualPayoutService;
use App\Services\StrowalletVirtualCardService;
use App\Support\AdminAudit;
use Filament\Support\Icons\Heroicon;
use Filament\Widgets\StatsOverviewWidget;
use Filament\Widgets\StatsOverviewWidget\Stat;
use Illuminate\Support\Facades\Cache;

/**
 * The first thing the team sees: how many people joined, what waits for someone, and whether the
 * card partner can still fund cards. Each role sees what is theirs.
 */
class OperationsOverview extends StatsOverviewWidget
{
    protected static ?int $sort = 1;

    protected int|string|array $columnSpan = 'full';

    protected ?string $pollingInterval = '60s';

    /**
     * Balanced 4-column layout on desktop: clean 2 rows of 4 cards.
     */
    protected int|array|null $columns = [
        'default' => 1,
        'sm' => 2,
        'md' => 2,
        'lg' => 4,
        'xl' => 4,
    ];

    protected function getStats(): array
    {
        $todayUsers = User::query()->where('created_at', '>=', now()->startOfDay())->count();

        $stats = [
            Stat::make('Total Customers', number_format(User::query()->count()))
                ->description($todayUsers.' joined today')
                ->descriptionIcon(Heroicon::OutlinedUserPlus)
                ->icon(Heroicon::OutlinedUsers)
                ->url('/admin/customers')
                ->color('primary'),
            Stat::make('Identity checks in progress', (string) KycSubmission::query()->whereIn('status', ['pending', 'in_review', 'submitted', 'processing'])->count())
                ->description('Pending KYC review')
                ->descriptionIcon(Heroicon::OutlinedIdentification)
                ->icon(Heroicon::OutlinedShieldCheck)
                ->url('/admin/identity-checks')
                ->color('gray'),
        ];

        if (AdminAudit::may('money.queues')) {
            $usdt = UsdtDeposit::query()->where('status', UsdtDeposit::HELD)->count();
            $cards = VirtualCardTransaction::query()->whereIn('type', ['top_up', 'withdraw'])->where('status', 'review')->whereNull('meta->provider_row')->count();
            $mfs = MfsTransfer::query()->whereIn('status', ['pending', 'pending_review', 'processing'])->count();
            $payouts = Transaction::query()->whereIn('type', array_keys(ManualPayoutService::TYPES))->where('direction', 'debit')->whereIn('status', ['pending', 'pending_review', 'processing'])->count();
            $float = Cache::remember('admin:ziiropay-balance', 600, fn () => app(StrowalletVirtualCardService::class)->accountBalance());
            $low = (float) config('services.cards.float_alert_below', 100);

            $stats[] = Stat::make('USDT deposits waiting', (string) $usdt)
                ->description($usdt > 0 ? 'Requires credit action' : 'All deposits clear')
                ->icon(Heroicon::OutlinedCurrencyDollar)
                ->url('/admin/usdt-deposits')
                ->color($usdt > 0 ? 'warning' : 'success');

            $stats[] = Stat::make('Card checks waiting', (string) $cards)
                ->description($cards > 0 ? 'Review pending' : 'All cards funded')
                ->icon(Heroicon::OutlinedCreditCard)
                ->url('/admin/card-checks')
                ->color($cards > 0 ? 'danger' : 'success');

            $stats[] = Stat::make('Mobile wallet transfers', (string) $mfs)
                ->description($mfs > 0 ? 'MFS transfers pending' : 'All transfers dispatched')
                ->icon(Heroicon::OutlinedDevicePhoneMobile)
                ->url('/admin/mfs-transfers')
                ->color($mfs > 0 ? 'warning' : 'success');

            $stats[] = Stat::make('Bank & bill payouts', (string) $payouts)
                ->description($payouts > 0 ? 'Disbursements waiting' : 'All payouts clear')
                ->icon(Heroicon::OutlinedBuildingLibrary)
                ->url('/admin/payouts')
                ->color($payouts > 0 ? 'warning' : 'success');

            $stats[] = Stat::make('ZiiroPay float balance', $float === null ? 'Unknown' : number_format($float, 2).' USD')
                ->description($float === null ? 'Could not be read' : ($float < $low ? 'Low balance: top it up' : 'Funds new cards & top-ups'))
                ->icon(Heroicon::OutlinedBanknotes)
                ->color($float === null || $float < $low ? 'danger' : 'success');
        }

        if (AdminAudit::may('tickets.view')) {
            $open = SupportTicket::query()->where('status', 'OPEN')->count();
            $stats[] = Stat::make('Tickets waiting', (string) $open)
                ->description($open > 0 ? 'Requires staff reply' : 'Inbox zero')
                ->icon(Heroicon::OutlinedChatBubbleLeftRight)
                ->url('/admin/tickets')
                ->color($open > 0 ? 'warning' : 'success');
        }

        return $stats;
    }
}
