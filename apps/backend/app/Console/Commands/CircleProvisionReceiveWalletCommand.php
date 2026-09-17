<?php

namespace App\Console\Commands;

use App\Models\User;
use App\Services\CryptoService;
use Illuminate\Console\Command;

class CircleProvisionReceiveWalletCommand extends Command
{
    protected $signature = 'crypto:circle:provision-receive {user_id} {asset=USDC} {network=POLYGON}';

    protected $description = 'Provision a Circle developer-controlled receive wallet/address for a user.';

    public function handle(CryptoService $crypto): int
    {
        $user = User::query()->find($this->argument('user_id'));
        if (! $user instanceof User) {
            $this->error('User not found.');

            return self::FAILURE;
        }

        try {
            $payload = $crypto->receiveAddress(
                $user,
                (string) $this->argument('asset'),
                (string) $this->argument('network'),
            );
        } catch (\Throwable $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        }

        $this->table(
            ['user_id', 'asset', 'network', 'provider', 'address'],
            [[
                $user->id,
                $payload['asset'] ?? '',
                $payload['network'] ?? '',
                $payload['provider'] ?? '',
                $payload['address'] ?? '',
            ]],
        );

        return self::SUCCESS;
    }
}
