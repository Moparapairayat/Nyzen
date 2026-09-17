<?php

namespace App\Console\Commands;

use App\Services\CircleDeveloperWalletService;
use Illuminate\Console\Command;

class CircleHealthCheckCommand extends Command
{
    protected $signature = 'crypto:circle:health-check';

    protected $description = 'Verify Circle developer-controlled configuration and connectivity.';

    public function handle(CircleDeveloperWalletService $circle): int
    {
        $status = $circle->configStatus();
        $this->table(
            ['provider', 'environment', 'configured', 'wallet_set_id', 'base_url'],
            [[
                $status['provider'],
                $status['environment'],
                $status['configured'] ? 'yes' : 'no',
                $status['wallet_set_id'] ?? '-',
                $status['base_url'],
            ]],
        );

        try {
            $publicKey = (string) data_get($circle->getEntityPublicKey(), 'data.publicKey', '');
            $this->info($publicKey !== '' ? 'Entity public key fetched.' : 'Entity public key missing in response.');
            if (! empty($status['wallet_set_id'])) {
                $this->info('Wallet set ID is present in configuration.');
            }
        } catch (\Throwable $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        }

        return self::SUCCESS;
    }
}
