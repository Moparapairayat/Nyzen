<?php

namespace App\Console\Commands;

use App\Models\Transaction;
use App\Services\ManualPayoutService;
use Illuminate\Console\Command;

class ListPayoutQueueCommand extends Command
{
    protected $signature = 'payouts:queue {--type= : bill_pay | education_fee | bank_transfer}';

    protected $description = 'List the bills, education fees and bank transfers waiting to be paid by hand, oldest first.';

    public function handle(ManualPayoutService $payouts): int
    {
        $type = $this->option('type') ? (string) $this->option('type') : null;
        if ($type !== null && ! array_key_exists($type, ManualPayoutService::TYPES)) {
            $this->error('Type must be one of: '.implode(', ', array_keys(ManualPayoutService::TYPES)));

            return self::FAILURE;
        }

        $rows = $payouts->queue($type);
        if ($rows->isEmpty()) {
            $this->info('Nothing waiting to be paid.');

            return self::SUCCESS;
        }

        $this->table(
            ['Reference', 'What', 'Status', 'Pay to', 'Account', 'Amount', 'Waiting'],
            $rows->map(function (Transaction $tx): array {
                $rawMeta = $tx->getAttribute('meta');
                $meta = is_array($rawMeta) ? $rawMeta : [];
                $payTo = $meta['biller'] ?? $meta['institution'] ?? $meta['institution_name'] ?? $meta['bank_name'] ?? data_get($meta, 'counterparty.name') ?? '-';
                $account = $meta['account_number'] ?? $meta['student_id'] ?? data_get($meta, 'beneficiary.account_number_masked') ?? '-';
                $payout = isset($meta['payout_amount'])
                    ? number_format((float) $meta['payout_amount'], 2).' '.($meta['payout_currency'] ?? '')
                    : number_format((float) $tx->amount, 2).' '.$tx->currency;

                return [
                    $tx->tx_ref,
                    ManualPayoutService::TYPES[$tx->type] ?? $tx->type,
                    $tx->status,
                    (string) $payTo,
                    (string) $account,
                    trim($payout),
                    $tx->created_at?->diffForHumans(short: true) ?? '-',
                ];
            })->all(),
        );

        $this->line('Sending:     php artisan payouts:set-status <reference> processing');
        $this->line('Paid:        php artisan payouts:set-status <reference> completed --provider-ref=<their reference>');
        $this->line('Can\'t pay:   php artisan payouts:set-status <reference> failed --note="<why>"   (refunds everything)');

        return self::SUCCESS;
    }
}
