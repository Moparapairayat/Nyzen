<?php

namespace App\Console\Commands;

use App\Http\Controllers\Api\VirtualCardController;
use App\Models\VirtualCardTransaction;
use Illuminate\Console\Command;
use RuntimeException;

/**
 * Card top-ups and withdrawals the card partner never confirmed: listed for a person, who checks
 * the ZiiroPay dashboard and says whether each one happened.
 */
class CardsReviewCommand extends Command
{
    protected $signature = 'cards:review
        {action=list : list (those waiting) | done (it happened) | failed (it did not)}
        {id? : The card transaction id, for done and failed}
        {--credited= : For a withdrawal that happened: what reached the wallet, if ZiiroPay took a fee}
        {--reference= : ZiiroPay\'s reference for it, if the dashboard shows one}';

    protected $description = 'Settle card top-ups and withdrawals the card partner never confirmed, after checking the ZiiroPay dashboard.';

    public function handle(): int
    {
        $action = (string) $this->argument('action');

        if ($action === 'list') {
            $rows = VirtualCardTransaction::query()
                ->whereIn('type', ['top_up', 'withdraw'])
                ->whereIn('status', ['review', 'pending'])
                ->whereNull('meta->provider_row')
                ->with('card')
                ->orderBy('id')
                ->get();
            if ($rows->isEmpty()) {
                $this->info('No card top-up or withdrawal is waiting.');

                return self::SUCCESS;
            }
            $this->table(
                ['Id', 'User', 'Card', 'What', 'Amount', 'State', 'Asked'],
                $rows->map(fn (VirtualCardTransaction $row): array => [
                    $row->id,
                    $row->user_id,
                    (string) ($row->card?->provider_card_id ?? $row->virtual_card_id),
                    $row->type === 'top_up' ? 'top-up' : 'withdrawal',
                    number_format((float) $row->amount, 2).' '.$row->currency,
                    $row->status === 'review' ? 'needs a person' : 'still being checked',
                    $row->created_at?->toDateTimeString() ?? '-',
                ])->all(),
            );
            $this->line('Find it in the ZiiroPay dashboard (card, amount, time), then:');
            $this->line('  php artisan cards:review done <id> [--credited=<what reached the wallet>] [--reference=<ZiiroPay ref>]');
            $this->line('  php artisan cards:review failed <id>');

            return self::SUCCESS;
        }

        if (! in_array($action, ['done', 'failed'], true)) {
            $this->error('Use list, done or failed.');

            return self::FAILURE;
        }
        $row = VirtualCardTransaction::query()->find((int) $this->argument('id'));
        if (! $row instanceof VirtualCardTransaction) {
            $this->error('No card transaction with that id.');

            return self::FAILURE;
        }
        $credited = $this->option('credited');
        if ($credited !== null && ! is_numeric($credited)) {
            $this->error('--credited must be a number.');

            return self::FAILURE;
        }

        try {
            $updated = app(VirtualCardController::class)->resolveHeld(
                $row,
                $action === 'done',
                $credited !== null ? (float) $credited : null,
                trim((string) $this->option('reference')),
            );
        } catch (RuntimeException $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        }

        $this->info("Card {$updated->type} {$updated->id} is now {$updated->status}.");

        return self::SUCCESS;
    }
}
