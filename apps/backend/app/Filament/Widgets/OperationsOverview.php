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

    protected ?string $pollingInterval = '60s';

    protected function getStats(): array
    {
        $stats = [
            Stat::make('Customers', number_format(User::query()->count()))
                ->description(User::query()->where('created_at', '>=', now()->startOfDay())->count().' joined today')
                ->color('primary'),
            Stat::make('Identity checks in progress', (string) KycSubmission::query()->whereIn('status', ['pending', 'in_review', 'submitted', 'processing'])->count())
                ->color('gray'),
        ];

        if (AdminAudit::may('money.queues')) {
            $usdt = UsdtDeposit::query()->where('status', UsdtDeposit::HELD)->count();
            $cards = VirtualCardTransaction::query()->whereIn('type', ['top_up', 'withdraw'])->where('status', 'review')->whereNull('meta->provider_row')->count();
            $mfs = MfsTransfer::query()->whereIn('status', ['pending', 'pending_review', 'processing'])->count();
            $payouts = Transaction::query()->whereIn('type', array_keys(ManualPayoutService::TYPES))->where('direction', 'debit')->whereIn('status', ['pending', 'pending_review', 'processing'])->count();
            $float = Cache::remember('admin:ziiropay-balance', 600, fn () => app(StrowalletVirtualCardService::class)->accountBalance());
            $low = (float) config('services.cards.float_alert_below', 100);

            $stats[] = Stat::make('USDT deposits waiting', (string) $usdt)->color($usdt > 0 ? 'warning' : 'success');
            $stats[] = Stat::make('Card checks waiting', (string) $cards)->color($cards > 0 ? 'danger' : 'success');
            $stats[] = Stat::make('Mobile wallet transfers to send', (string) $mfs)->color($mfs > 0 ? 'warning' : 'success');
            $stats[] = Stat::make('Bank, bill & school payouts', (string) $payouts)->color($payouts > 0 ? 'warning' : 'success');
            $stats[] = Stat::make('ZiiroPay balance', $float === null ? 'unknown' : number_format($float, 2).' USD')
                ->description($float === null ? 'Could not be read' : ($float < $low ? 'Low: top it up' : 'Funds new cards and top-ups'))
                ->color($float === null || $float < $low ? 'danger' : 'success');
        }

        if (AdminAudit::may('tickets.view')) {
            $open = SupportTicket::query()->where('status', 'OPEN')->count();
            $stats[] = Stat::make('Tickets waiting for us', (string) $open)->color($open > 0 ? 'warning' : 'success');
        }

        return $stats;
    }
}
