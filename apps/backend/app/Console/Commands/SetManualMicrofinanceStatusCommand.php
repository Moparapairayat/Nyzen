<?php

namespace App\Console\Commands;

use App\Models\Transaction;
use App\Services\MicrofinanceLifecycleService;
use Illuminate\Console\Command;

class SetManualMicrofinanceStatusCommand extends Command
{
    protected $signature = 'microfinance:set-status
        {reference : Transaction reference or microfinance transaction id}
        {status : pending_review|processing|completed|success|failed}
        {--note= : Optional status note}';

    protected $description = 'Manually update a microfinance payment status without an external provider.';

    public function handle(MicrofinanceLifecycleService $lifecycle): int
    {
        $reference = trim((string) $this->argument('reference'));
        $status = trim((string) $this->argument('status'));
        $note = trim((string) $this->option('note'));

        $transaction = Transaction::query()
            ->where('type', 'microfinance')
            ->where(function ($builder) use ($reference): void {
                $builder->where('tx_ref', urldecode($reference))
                    ->orWhere('id', $reference);
            })
            ->first();

        if (! $transaction instanceof Transaction) {
            $this->error('Microfinance transaction not found.');

            return self::FAILURE;
        }

        $updated = $lifecycle->manuallySetStatus(
            $transaction,
            $status,
            $note !== '' ? $note : null,
            'ops',
        );

        $this->info(sprintf(
            'Microfinance payment %s updated to %s.',
            $updated->tx_ref,
            strtoupper((string) $updated->status),
        ));

        return self::SUCCESS;
    }
}
