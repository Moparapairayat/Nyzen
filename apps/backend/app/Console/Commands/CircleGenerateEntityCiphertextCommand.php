<?php

namespace App\Console\Commands;

use App\Services\CircleDeveloperWalletService;
use Illuminate\Console\Command;

class CircleGenerateEntityCiphertextCommand extends Command
{
    protected $signature = 'crypto:circle:entity-ciphertext';

    protected $description = 'Generate the encrypted Circle entity secret ciphertext for console registration.';

    public function handle(CircleDeveloperWalletService $circle): int
    {
        try {
            $ciphertext = $circle->generateEntitySecretCiphertext();
        } catch (\Throwable $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        }

        $this->line($ciphertext);

        return self::SUCCESS;
    }
}
