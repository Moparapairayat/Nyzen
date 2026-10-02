<?php

namespace App\Console\Commands;

use App\Models\VirtualCard;
use App\Models\VirtualCardTransaction;
use App\Services\Ledger\LedgerService;
use App\Services\ResendMailService;
use App\Services\StrowalletVirtualCardService;
use Illuminate\Console\Command;

/**
 * Whether the cards add up: our ZiiroPay balance can still fund new cards and top-ups, what the
 * books say is on cards matches what the cards hold, and nothing waits on a person for long.
 */
class CardsReconcileCommand extends Command
{
    protected $signature = 'cards:reconcile';

    protected $description = 'Check the ZiiroPay balance, card money in the books against the cards, and card transactions waiting for review.';

    public function handle(StrowalletVirtualCardService $cards, LedgerService $ledger): int
    {
        $account = $cards->accountBalance();
        $alertBelow = (float) config('services.cards.float_alert_below', 100);
        $onCards = round((float) VirtualCard::query()
            ->whereNotIn('status', ['failed', 'canceled', 'cancelled'])
            ->sum('balance'), 2);
        $inBooks = (float) $ledger->system(LedgerService::PURPOSE_CARD_FLOAT, 'USD')->fresh()->balance()->toDecimal();
        $drift = round($inBooks - $onCards, 2);
        $waiting = VirtualCardTransaction::query()
            ->whereIn('type', ['top_up', 'withdraw'])
            ->where('status', 'review')
            ->whereNull('meta->provider_row')
            ->count();

        $this->table(['', ''], [
            ['ZiiroPay balance', $account === null ? 'unknown' : number_format($account, 2).' USD'],
            ['On customers\' cards', number_format($onCards, 2).' USD'],
            ['Card money in the books', number_format($inBooks, 2).' USD'],
            ['Difference', number_format($drift, 2).' USD'],
            ['Waiting for review', (string) $waiting],
        ]);

        $problems = [];
        if ($account === null) {
            $problems[] = 'ZiiroPay\'s balance could not be read.';
        } elseif ($account < $alertBelow) {
            $problems[] = sprintf('ZiiroPay holds %s USD, below %s: top it up before card orders and top-ups start failing.', number_format($account, 2), number_format($alertBelow, 2));
        }
        // Card payments aren't booked yet, so the books run ahead of the cards by what was spent;
        // a sudden jump still says something moved without being booked.
        if (abs($drift) >= 1) {
            $problems[] = sprintf('The books say %s USD is on cards; the cards hold %s USD (difference %s, mostly card spending).', number_format($inBooks, 2), number_format($onCards, 2), number_format($drift, 2));
        }
        if ($waiting > 0) {
            $problems[] = sprintf('%d card top-up%s or withdrawal%s wait for a person: php artisan cards:review', $waiting, $waiting === 1 ? '' : 's', $waiting === 1 ? '' : 's');
        }

        if ($problems === []) {
            $this->info('Cards add up.');

            return self::SUCCESS;
        }
        foreach ($problems as $problem) {
            $this->warn($problem);
        }
        // Only what needs someone now is emailed: a low or unread balance, or anything waiting.
        $urgent = $account === null || $account < $alertBelow || $waiting > 0;
        if ($urgent) {
            try {
                app(ResendMailService::class)->sendAppNotification(
                    (string) config('services.strowallet.usdt.ops_inbox'),
                    'Cards need a look',
                    'Card reconciliation',
                    implode(' ', $problems),
                    [
                        'ZiiroPay balance' => $account === null ? 'unknown' : number_format($account, 2).' USD',
                        'On customers\' cards' => number_format($onCards, 2).' USD',
                        'Waiting for review' => (string) $waiting,
                    ],
                );
            } catch (\Throwable $e) {
                $this->error('Could not email operations: '.$e->getMessage());
            }
        }

        return $urgent ? self::FAILURE : self::SUCCESS;
    }
}
