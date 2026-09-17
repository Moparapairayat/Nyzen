<?php

namespace App\Console\Commands;

use App\Services\CircleDeveloperWalletService;
use Illuminate\Console\Command;

class CircleCreateWalletSetCommand extends Command
{
    protected $signature = 'crypto:circle:create-wallet-set {name=NyZen Primary Wallet Set}';

    protected $description = 'Create a Circle developer-controlled wallet set for NyZen.';

    public function handle(CircleDeveloperWalletService $circle): int
    {
        try {
            $response = $circle->createWalletSet((string) $this->argument('name'));
        } catch (\Throwable $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        }

        $walletSetId = (string) data_get($response, 'data.walletSet.id', '');
        $this->info('Circle wallet set created.');
        if ($walletSetId !== '') {
            $this->line('Wallet Set ID: '.$walletSetId);
        }

        return self::SUCCESS;
    }
}
