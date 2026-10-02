<?php

namespace App\Console\Commands;

use App\Models\Admin;
use App\Models\KycSubmission;
use App\Models\MfsTransfer;
use App\Models\SupportTicket;
use App\Models\Transaction;
use App\Models\UsdtDeposit;
use App\Models\User;
use App\Models\VirtualCard;
use App\Models\VirtualCardTransaction;
use App\Services\ManualPayoutService;
use App\Services\ResendMailService;
use App\Services\StrowalletVirtualCardService;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;

/**
 * Yesterday in one email to the owners: who joined, what moved, what NyZen earned, and what is
 * still waiting for someone this morning.
 */
class AdminDailyReportCommand extends Command
{
    protected $signature = 'admin:daily-report {--date= : The day to report (Y-m-d), yesterday by default}';

    protected $description = 'Email the owners yesterday\'s numbers and what waits for the team.';

    public function handle(StrowalletVirtualCardService $cards): int
    {
        $timezone = (string) config('services.admin.report_timezone', 'Asia/Dhaka');
        $day = $this->option('date')
            ? Carbon::parse((string) $this->option('date'), $timezone)
            : now($timezone)->subDay();
        $from = $day->copy()->startOfDay()->utc();
        $until = $day->copy()->endOfDay()->utc();
        $between = fn ($query) => $query->whereBetween('created_at', [$from, $until]);

        $done = fn () => $between(Transaction::query())->whereIn('status', ['success', 'completed']);
        $moved = fn (string $currency): float => round((float) $done()->where('currency', $currency)->sum(\DB::raw('ABS(amount)')), 2);
        $earned = fn (string $currency): float => round((float) $done()->where('currency', $currency)->sum('fee')
            + (float) $done()->where('currency', $currency)->where('type', 'virtual_card_issue')->sum(\DB::raw('ABS(amount)')), 2);
        $float = $cards->accountBalance();

        $rows = [
            'New customers' => (string) $between(User::query())->count(),
            'Identities approved' => (string) KycSubmission::query()->where('status', 'approved')->whereBetween('reviewed_at', [$from, $until])->count(),
            'Cards made' => (string) $between(VirtualCard::query())->whereNotIn('status', ['failed'])->count(),
            'USD moved' => number_format($moved('USD'), 2),
            'USDT moved' => number_format($moved('USDT'), 2),
            'Fees earned' => number_format($earned('USD'), 2).' USD · '.number_format($earned('USDT'), 2).' USDT',
            'Waiting now: USDT deposits' => (string) UsdtDeposit::query()->where('status', UsdtDeposit::HELD)->count(),
            'Waiting now: card checks' => (string) VirtualCardTransaction::query()->whereIn('type', ['top_up', 'withdraw'])->where('status', 'review')->whereNull('meta->provider_row')->count(),
            'Waiting now: mobile wallet transfers' => (string) MfsTransfer::query()->whereIn('status', ['pending', 'pending_review', 'processing'])->count(),
            'Waiting now: bank, bill & school payouts' => (string) Transaction::query()->whereIn('type', array_keys(ManualPayoutService::TYPES))->where('direction', 'debit')->whereIn('status', ['pending', 'pending_review', 'processing'])->count(),
            'Waiting now: identity checks' => (string) KycSubmission::query()->whereIn('status', ['in_review', 'escalated'])->count(),
            'Waiting now: support tickets' => (string) SupportTicket::query()->where('status', 'OPEN')->count(),
            'ZiiroPay balance' => $float === null ? 'could not be read' : number_format($float, 2).' USD',
        ];

        $this->table(['', $day->toFormattedDateString()], collect($rows)->map(fn (string $value, string $key): array => [$key, $value])->values()->all());

        $owners = Admin::query()->where('role', Admin::OWNER)->where('is_active', true)->pluck('email');
        foreach ($owners as $email) {
            try {
                app(ResendMailService::class)->sendAppNotification(
                    (string) $email,
                    'NyZen yesterday: '.$day->toFormattedDateString(),
                    'Your daily NyZen report',
                    'Yesterday’s numbers, and what is waiting for the team this morning.',
                    $rows,
                );
            } catch (\Throwable $exception) {
                $this->error('Could not email '.$email.': '.$exception->getMessage());
            }
        }
        $this->info('Sent to '.$owners->count().' owner'.($owners->count() === 1 ? '' : 's').'.');

        return self::SUCCESS;
    }
}
