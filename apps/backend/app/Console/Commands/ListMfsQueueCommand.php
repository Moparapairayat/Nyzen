<?php

namespace App\Console\Commands;

use App\Models\MfsTransfer;
use Illuminate\Console\Command;

class ListMfsQueueCommand extends Command
{
    protected $signature = 'mfs:queue';

    protected $description = 'List the mobile wallet transfers waiting to be sent, oldest first.';

    public function handle(): int
    {
        $rows = MfsTransfer::query()
            ->whereIn('status', ['pending', 'pending_review', 'processing'])
            ->orderBy('id')
            ->limit(500)
            ->get();

        if ($rows->isEmpty()) {
            $this->info('Nothing waiting to be sent.');

            return self::SUCCESS;
        }

        $this->table(
            ['Reference', 'Status', 'Wallet', 'Number', 'Name', 'Send', 'Waiting'],
            $rows->map(fn (MfsTransfer $row): array => [
                $row->reference,
                $row->status === 'processing' ? 'sending' : 'waiting',
                $row->provider ?: '-',
                $row->recipient_mobile ?: '-',
                $row->recipient_name ?: '-',
                number_format((float) $row->payout_amount, 2).' '.$row->payout_currency,
                $row->created_at?->diffForHumans(short: true) ?? '-',
            ])->all(),
        );

        $this->line('Start one:  php artisan mfs:set-status <reference> processing');
        $this->line('Done:       php artisan mfs:set-status <reference> completed --provider-ref=<wallet transaction ID>');
        $this->line('Can\'t send: php artisan mfs:set-status <reference> failed --note="<why>"   (refunds the sender)');

        return self::SUCCESS;
    }
}
