<?php

namespace App\Console\Commands;

use App\Services\PiiProtectionService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class BackfillOperationalPiiCommand extends Command
{
    protected $signature = 'pii:backfill-operational {--chunk=250 : Max rows per table chunk}';

    protected $description = 'Backfill encrypted/hash PII companion columns for operational, banking, and savings tables.';

    public function handle(PiiProtectionService $pii): int
    {
        $chunk = max((int) $this->option('chunk'), 1);
        $stats = [
            'updated' => 0,
        ];

        $this->backfill($stats, 'mfs_transfers', 'recipient_mobile', fn ($value) => $pii->phone('recipient_mobile', $value), $chunk);
        $this->backfill($stats, 'bill_payments', 'account_number', fn ($value) => $pii->identifier('account_number', $value), $chunk);
        $this->backfill($stats, 'gift_card_orders', 'recipient_email', fn ($value) => $pii->email('recipient_email', $value), $chunk);
        $this->backfill($stats, 'airtime_topups', 'recipient_mobile', fn ($value) => $pii->phone('recipient_mobile', $value), $chunk);
        $this->backfill($stats, 'education_fee_payments', 'student_identifier', fn ($value) => $pii->identifier('student_identifier', $value), $chunk);
        $this->backfill($stats, 'microfinance_payments', 'member_identifier', fn ($value) => $pii->identifier('member_identifier', $value), $chunk);
        $this->backfill($stats, 'microfinance_payments', 'registered_mobile', fn ($value) => $pii->phone('registered_mobile', $value), $chunk);
        $this->backfill($stats, 'donation_payments', 'donor_email', fn ($value) => $pii->email('donor_email', $value), $chunk);
        $this->backfill($stats, 'bank_beneficiaries', 'account_number', fn ($value) => $pii->identifier('account_number', $value), $chunk);
        $this->backfill($stats, 'user_bank_accounts', 'account_number', fn ($value) => $pii->identifier('account_number', $value), $chunk);
        $this->backfill($stats, 'savings_plans', 'account_number', fn ($value) => $pii->identifier('account_number', $value), $chunk);

        $this->info(sprintf('PII operational backfill completed. updated=%d', $stats['updated']));

        return self::SUCCESS;
    }

    /**
     * @param  callable(string|null): array<string, string|null>  $builder
     * @param  array{updated:int}  $stats
     */
    private function backfill(array &$stats, string $table, string $column, callable $builder, int $chunk): void
    {
        $hashColumn = "{$column}_hash";

        DB::table($table)
            ->select(['id', $column])
            ->whereNotNull($column)
            ->where(function ($query) use ($hashColumn) {
                $query->whereNull($hashColumn)->orWhere($hashColumn, '');
            })
            ->orderBy('id')
            ->chunk($chunk, function ($rows) use (&$stats, $table, $column, $builder) {
                foreach ($rows as $row) {
                    $payload = $builder($row->{$column});
                    DB::table($table)->where('id', $row->id)->update($payload);
                    $stats['updated']++;
                }
            });
    }
}
