<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Snapshot FX rates for safely merging legacy multi-wallet rows into one wallet.
     *
     * @var array<string, float>
     */
    private array $usdRates = [
        'USD' => 1.0,
        'EUR' => 0.92,
        'GBP' => 0.79,
        'BDT' => 121.0,
    ];

    public function up(): void
    {
        if (! Schema::hasTable('wallets')) {
            return;
        }

        $this->consolidateLegacyWalletRows();

        Schema::table('wallets', function (Blueprint $table): void {
            $table->unique('user_id');
        });

        Schema::table('wallets', function (Blueprint $table): void {
            $table->dropUnique('wallets_user_id_currency_unique');
        });
    }

    public function down(): void
    {
        if (! Schema::hasTable('wallets')) {
            return;
        }

        Schema::table('wallets', function (Blueprint $table): void {
            $table->unique(['user_id', 'currency']);
        });

        Schema::table('wallets', function (Blueprint $table): void {
            $table->dropUnique('wallets_user_id_unique');
        });
    }

    private function consolidateLegacyWalletRows(): void
    {
        $userIds = DB::table('wallets')
            ->select('user_id')
            ->groupBy('user_id')
            ->havingRaw('COUNT(*) > 1')
            ->pluck('user_id');

        foreach ($userIds as $userId) {
            DB::transaction(function () use ($userId): void {
                $wallets = DB::table('wallets')
                    ->where('user_id', $userId)
                    ->lockForUpdate()
                    ->orderBy('id')
                    ->get();

                if ($wallets->count() <= 1) {
                    return;
                }

                $targetCurrency = $this->preferredCurrencyForUser((int) $userId, $wallets);
                $primary = $wallets->firstWhere('currency', $targetCurrency)
                    ?? $wallets->firstWhere('status', 'active')
                    ?? $wallets->sortByDesc('id')->first();

                if (! $primary) {
                    return;
                }

                $combinedBalance = 0.0;
                foreach ($wallets as $wallet) {
                    $combinedBalance += $this->convertAmount(
                        (float) $wallet->balance,
                        (string) $wallet->currency,
                        $targetCurrency,
                    );
                }

                $walletIds = $wallets->pluck('id')->map(fn ($id) => (int) $id);
                $duplicateIds = $walletIds
                    ->filter(fn (int $id): bool => $id !== (int) $primary->id)
                    ->values()
                    ->all();

                if ($duplicateIds !== []) {
                    if (Schema::hasTable('transactions')) {
                        DB::table('transactions')
                            ->whereIn('wallet_id', $duplicateIds)
                            ->update(['wallet_id' => $primary->id]);
                    }

                    if (Schema::hasTable('virtual_cards')) {
                        DB::table('virtual_cards')
                            ->whereIn('wallet_id', $duplicateIds)
                            ->update(['wallet_id' => $primary->id]);
                    }
                }

                DB::table('wallets')
                    ->where('id', $primary->id)
                    ->update([
                        'currency' => $targetCurrency,
                        'balance' => round($combinedBalance, 2),
                        'status' => 'active',
                        'updated_at' => now(),
                    ]);

                if ($duplicateIds !== []) {
                    DB::table('wallets')
                        ->whereIn('id', $duplicateIds)
                        ->delete();
                }
            });
        }
    }

    private function preferredCurrencyForUser(int $userId, Collection $wallets): string
    {
        $preferred = 'USD';
        $activeWallet = $wallets->firstWhere('status', 'active');
        $latestWallet = $wallets->sortByDesc('id')->first();

        if (Schema::hasTable('user_app_preferences')) {
            $stored = DB::table('user_app_preferences')
                ->where('user_id', $userId)
                ->value('currency');

            if (is_string($stored) && $stored !== '') {
                $preferred = strtoupper($stored);
            }
        }

        if (! array_key_exists($preferred, $this->usdRates)) {
            $preferred = strtoupper((string) ($activeWallet->currency ?? 'USD'));
        }

        if (! array_key_exists($preferred, $this->usdRates)) {
            $preferred = strtoupper((string) ($latestWallet->currency ?? 'USD'));
        }

        return array_key_exists($preferred, $this->usdRates) ? $preferred : 'USD';
    }

    private function convertAmount(float $amount, string $fromCurrency, string $toCurrency): float
    {
        $from = strtoupper(trim($fromCurrency));
        $to = strtoupper(trim($toCurrency));

        if ($from === $to) {
            return round($amount, 2);
        }

        $fromRate = (float) ($this->usdRates[$from] ?? 1.0);
        $toRate = (float) ($this->usdRates[$to] ?? 1.0);

        if ($fromRate <= 0 || $toRate <= 0) {
            return round($amount, 2);
        }

        return round($amount * ($toRate / $fromRate), 2);
    }
};
