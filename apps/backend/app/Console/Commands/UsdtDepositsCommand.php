<?php

namespace App\Console\Commands;

use App\Models\UsdtDeposit;
use App\Services\UsdtDepositService;
use Illuminate\Console\Command;
use RuntimeException;

class UsdtDepositsCommand extends Command
{
    protected $signature = 'usdt:deposits
        {action=held : held (list those waiting) | approve | reject}
        {id? : The deposit id, for approve and reject}
        {--reason= : Why it is rejected}';

    protected $description = 'Review USDT deposits that wait for a person: too small, very large, or not confirmed by Strowallet history.';

    public function handle(UsdtDepositService $deposits): int
    {
        $action = (string) $this->argument('action');

        if ($action === 'held') {
            $rows = UsdtDeposit::query()->where('status', UsdtDeposit::HELD)->with('depositAddress')->orderBy('id')->get();
            if ($rows->isEmpty()) {
                $this->info('No USDT deposit is waiting.');

                return self::SUCCESS;
            }
            $this->table(
                ['Id', 'User', 'Amount', 'Hash', 'Why', 'Waiting'],
                $rows->map(fn (UsdtDeposit $row): array => [
                    $row->id,
                    $row->user_id,
                    number_format((float) $row->amount, 2).' USDT',
                    $row->tx_hash,
                    (string) $row->hold_reason,
                    $row->created_at?->diffForHumans(short: true) ?? '-',
                ])->all(),
            );
            $this->line('Check the hash on tronscan.org, then:');
            $this->line('  php artisan usdt:deposits approve <id>');
            $this->line('  php artisan usdt:deposits reject <id> --reason="<why>"');

            return self::SUCCESS;
        }

        $deposit = UsdtDeposit::query()->find((int) $this->argument('id'));
        if (! $deposit instanceof UsdtDeposit) {
            $this->error('No USDT deposit with that id.');

            return self::FAILURE;
        }

        try {
            $updated = match ($action) {
                'approve' => $deposits->approve($deposit),
                'reject' => $deposits->reject($deposit, (string) ($this->option('reason') ?: 'Rejected after review.')),
                default => throw new RuntimeException('Use held, approve or reject.'),
            };
        } catch (RuntimeException $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }

        $this->info("USDT deposit {$updated->id} is now {$updated->status}.");

        return self::SUCCESS;
    }
}
