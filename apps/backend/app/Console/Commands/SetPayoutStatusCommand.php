<?php

namespace App\Console\Commands;

use App\Services\ManualPayoutService;
use Illuminate\Console\Command;
use Illuminate\Validation\ValidationException;

class SetPayoutStatusCommand extends Command
{
    protected $signature = 'payouts:set-status
        {reference : Transaction reference or id}
        {status : processing (you are paying it) | completed (it was paid) | failed (refund the person)}
        {--provider-ref= : The biller\'s, school\'s or bank\'s own reference; required for completed}
        {--note= : A note shown to the person}';

    protected $description = 'Move a bill, education fee or bank transfer on once you have paid it by hand.';

    public function handle(ManualPayoutService $payouts): int
    {
        $payout = $payouts->find((string) $this->argument('reference'));
        if ($payout === null) {
            $this->error('No bill, education fee or bank transfer with that reference.');

            return self::FAILURE;
        }

        try {
            $updated = $payouts->setStatus(
                $payout,
                (string) $this->argument('status'),
                (string) $this->option('provider-ref'),
                $this->option('note') ? (string) $this->option('note') : null,
            );
        } catch (ValidationException $e) {
            $this->error((string) (collect($e->errors())->flatten()->first() ?? $e->getMessage()));

            return self::FAILURE;
        }

        $this->info(sprintf('%s %s is now %s.', ManualPayoutService::TYPES[$updated->type], $updated->tx_ref, strtoupper((string) $updated->status)));

        return self::SUCCESS;
    }
}
