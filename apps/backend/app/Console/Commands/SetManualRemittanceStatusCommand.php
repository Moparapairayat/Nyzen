<?php

namespace App\Console\Commands;

use App\Models\Transaction;
use App\Services\RemittanceLifecycleService;
use Illuminate\Console\Command;

class SetManualRemittanceStatusCommand extends Command
{
    protected $signature = 'remittances:set-status
        {reference : Transaction reference or remittance transaction id}
        {status : pending_review|partner_processing|processing|delivered|success|failed|returned}
        {--note= : Optional status note}';

    protected $description = 'Manually update a remittance request status without an external provider.';

    public function handle(RemittanceLifecycleService $lifecycle): int
    {
        $reference = trim((string) $this->argument('reference'));
        $status = trim((string) $this->argument('status'));
        $note = trim((string) $this->option('note'));

        $transaction = Transaction::query()
            ->where('type', 'remittance')
            ->where(function ($builder) use ($reference): void {
                $builder->where('tx_ref', urldecode($reference))
                    ->orWhere('id', $reference);
            })
            ->first();

        if (! $transaction instanceof Transaction) {
            $this->error('Remittance transaction not found.');

            return self::FAILURE;
        }

        $updated = $lifecycle->manuallySetStatus(
            $transaction,
            $status,
            $note !== '' ? $note : null,
            'ops',
        );

        $this->info(sprintf(
            'Remittance %s updated to %s.',
            $updated->tx_ref,
            strtoupper((string) $updated->status),
        ));

        return self::SUCCESS;
    }
}
