<?php

namespace App\Console\Commands;

use App\Models\MfsTransfer;
use App\Services\MfsLifecycleService;
use Illuminate\Console\Command;
use Illuminate\Validation\ValidationException;

class SetManualMfsStatusCommand extends Command
{
    protected $signature = 'mfs:set-status
        {reference : Transfer reference, transaction reference or id}
        {status : processing (you are sending it) | completed (it arrived) | failed (refund the sender)}
        {--provider-ref= : The wallet\'s own transaction ID; required for completed}
        {--note= : A note shown to the sender}';

    protected $description = 'Move a mobile wallet transfer on once you have sent it by hand.';

    public function handle(MfsLifecycleService $lifecycle): int
    {
        $reference = trim((string) $this->argument('reference'));
        $status = trim((string) $this->argument('status'));
        $note = trim((string) $this->option('note'));

        $transfer = MfsTransfer::query()
            ->with('transaction')
            ->where(function ($builder) use ($reference): void {
                $builder->where('reference', urldecode($reference))
                    ->orWhere('id', $reference)
                    ->orWhere('transaction_id', $reference)
                    ->orWhereHas('transaction', fn ($query) => $query->where('tx_ref', urldecode($reference)));
            })
            ->first();

        if (! $transfer instanceof MfsTransfer) {
            $this->error('MFS transfer not found.');

            return self::FAILURE;
        }

        try {
            $updated = $lifecycle->manuallySetStatus(
                $transfer,
                $status,
                $note !== '' ? $note : null,
                'ops',
                (string) $this->option('provider-ref'),
            );
        } catch (ValidationException $e) {
            $this->error(collect($e->errors())->flatten()->first() ?? $e->getMessage());

            return self::FAILURE;
        }

        $this->info(sprintf('MFS transfer %s is now %s.', $updated->tx_ref, strtoupper((string) $updated->status)));

        return self::SUCCESS;
    }
}
