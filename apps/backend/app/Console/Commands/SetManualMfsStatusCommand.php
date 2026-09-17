<?php

namespace App\Console\Commands;

use App\Models\MfsTransfer;
use App\Services\MfsLifecycleService;
use Illuminate\Console\Command;

class SetManualMfsStatusCommand extends Command
{
    protected $signature = 'mfs:set-status
        {reference : Transaction reference or MFS transaction id}
        {status : pending_review|processing|completed|success|failed}
        {--note= : Optional status note}';

    protected $description = 'Manually update an MFS transfer status without an external provider.';

    public function handle(MfsLifecycleService $lifecycle): int
    {
        $reference = trim((string) $this->argument('reference'));
        $status = trim((string) $this->argument('status'));
        $note = trim((string) $this->option('note'));

        $transfer = MfsTransfer::query()
            ->where(function ($builder) use ($reference): void {
                $builder->where('reference', urldecode($reference))
                    ->orWhere('id', $reference)
                    ->orWhere('transaction_id', $reference);
            })
            ->first();

        if (! $transfer instanceof MfsTransfer) {
            $this->error('MFS transaction not found.');

            return self::FAILURE;
        }

        $updated = $lifecycle->manuallySetStatus(
            $transfer,
            $status,
            $note !== '' ? $note : null,
            'ops',
        );

        $this->info(sprintf(
            'MFS transfer %s updated to %s.',
            $updated->tx_ref,
            strtoupper((string) $updated->status),
        ));

        return self::SUCCESS;
    }
}
