<?php

namespace App\Console\Commands;

use App\Models\User;
use App\Models\Wallet;
use App\Services\WalletFlowService;
use Illuminate\Console\Command;

/**
 * Carries every wallet balance that predates the ledger into it. Safe to run
 * repeatedly: each wallet is opened at most once.
 */
class LedgerOpenBalancesCommand extends Command
{
    protected $signature = 'ledger:open-balances';

    protected $description = 'Post opening balances for wallets created before the ledger.';

    public function handle(WalletFlowService $wallets): int
    {
        $opened = 0;

        Wallet::query()
            ->where('balance', '>', 0)
            ->orderBy('id')
            ->chunkById(200, function ($rows) use ($wallets, &$opened): void {
                foreach ($rows as $wallet) {
                    $user = User::query()->find($wallet->user_id);
                    if (! $user instanceof User) {
                        continue;
                    }

                    $account = $wallets->openedLedgerWallet($user, (string) $wallet->currency);
                    if ($account->balance_minor > 0) {
                        $opened++;
                    }
                }
            });

        $this->info("Wallets with a ledger balance: {$opened}.");

        return self::SUCCESS;
    }
}
