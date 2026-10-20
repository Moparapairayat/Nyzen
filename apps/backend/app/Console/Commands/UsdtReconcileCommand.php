<?php

namespace App\Console\Commands;

use App\Models\UsdtWithdrawal;
use App\Services\ResendMailService;
use App\Services\UsdtDepositService;
use Illuminate\Console\Command;

class UsdtReconcileCommand extends Command
{
    protected $signature = 'usdt:reconcile';

    protected $description = 'Check that ZiiroPay holds enough for what customers own in USDT and USDC, and tell operations when it does not.';

    public function handle(UsdtDepositService $deposits): int
    {
        $report = $deposits->reconcile();
        $provider = $report['provider_usdt'] === null ? 'unknown' : number_format($report['provider_usdt'], 2).' USDT';
        $providerUsdc = $report['provider_usdc'] === null ? 'unknown' : number_format($report['provider_usdc'], 2).' USDC';
        $sendsWaiting = UsdtWithdrawal::query()->needingAPerson();
        $sendsWaitingCount = (clone $sendsWaiting)->count();
        $sendsWaitingAmount = round((float) (clone $sendsWaiting)->sum('amount'), 2);

        $this->table(['', ''], [
            ['Owed to customers', number_format($report['owed'], 2).' USDT'],
            ['  of which USDT balances', number_format($report['owed_usdt'], 2)],
            ['  of which added to USD balances', number_format($report['owed_usd_from_usdt'], 2)],
            ['Moved to the main account so far', number_format($report['moved_to_main'], 2).' USDT'],
            ['Held in ZiiroPay sub-accounts', $provider],
            ['Short by', number_format($report['short_by'], 2)],
            ['USDC added to USD balances', number_format($report['owed_usdc'], 2).' USDC'],
            ['USDC held in sub-accounts', $providerUsdc],
            ['USDC short by', number_format($report['usdc_short_by'], 2)],
            ['Deposits waiting for review', $report['held_count'].' ('.number_format($report['held_amount'], 2).')'],
            ['Sends waiting for review', $sendsWaitingCount.' ('.number_format($sendsWaitingAmount, 2).' USDT)'],
        ]);

        $problems = [];
        if ($report['provider_usdt'] === null) {
            $problems[] = 'A ZiiroPay sub-account balance could not be read.';
        } else {
            if ($report['short_by'] > 0) {
                $problems[] = sprintf('ZiiroPay sub-accounts hold %s USDT less than customers own.', number_format($report['short_by'], 2));
            }
            if ($report['usdc_short_by'] > 0) {
                $problems[] = sprintf('ZiiroPay sub-accounts hold %s USDC less than was added to USD balances.', number_format($report['usdc_short_by'], 2));
            }
        }
        if ($report['held_count'] > 0) {
            $problems[] = sprintf('%d deposit%s wait for review: php artisan usdt:deposits', $report['held_count'], $report['held_count'] === 1 ? '' : 's');
        }
        if ($sendsWaitingCount > 0) {
            $problems[] = sprintf('%d USDT send%s wait for review in the admin panel.', $sendsWaitingCount, $sendsWaitingCount === 1 ? '' : 's');
        }

        if ($problems === []) {
            $this->info('USDT adds up, and so does USDC.');

            return self::SUCCESS;
        }

        foreach ($problems as $problem) {
            $this->warn($problem);
        }
        try {
            app(ResendMailService::class)->sendAppNotification(
                (string) config('services.usdt.ops_inbox'),
                'USDT needs a look',
                'USDT reconciliation',
                implode(' ', $problems),
                [
                    'Owed to customers' => number_format($report['owed'], 2).' USDT',
                    'Of which added to USD balances' => number_format($report['owed_usd_from_usdt'], 2),
                    'Held in ZiiroPay sub-accounts' => $provider,
                    'Short by' => number_format($report['short_by'], 2),
                    'USDC added to USD balances' => number_format($report['owed_usdc'], 2).' USDC',
                    'USDC held in sub-accounts' => $providerUsdc,
                    'Deposits waiting for review' => $report['held_count'].' ('.number_format($report['held_amount'], 2).')',
                    'Sends waiting for review' => $sendsWaitingCount.' ('.number_format($sendsWaitingAmount, 2).' USDT)',
                ],
            );
        } catch (\Throwable $e) {
            $this->error('Could not email operations: '.$e->getMessage());
        }

        return $report['short_by'] > 0 || $report['usdc_short_by'] > 0 ? self::FAILURE : self::SUCCESS;
    }
}
