<?php

use App\Models\Transaction;
use App\Models\User;
use App\Models\UserNotification;
use App\Models\Wallet;
use App\Services\StatementService;
use Illuminate\Support\Carbon;

/** A completed transaction for the user, dated in the given month. */
function spendIn(User $user, Carbon $when): void
{
    $wallet = Wallet::query()->firstOrCreate(
        ['user_id' => $user->id, 'currency' => 'USD'],
        ['balance' => '100.00', 'status' => 'active'],
    );

    $tx = Transaction::query()->create([
        'user_id' => $user->id,
        'wallet_id' => $wallet->id,
        'tx_ref' => 'TX'.strtoupper(bin2hex(random_bytes(5))),
        'type' => 'bill_pay',
        'direction' => 'debit',
        'amount' => '12.00',
        'fee' => '0.00',
        'net_amount' => '12.00',
        'currency' => 'USD',
        'status' => 'completed',
    ]);
    $tx->forceFill(['created_at' => $when, 'updated_at' => $when])->save();
}

test('people who used their wallet last month hear once that the statement is ready', function () {
    $lastMonth = now()->subMonthNoOverflow()->startOfMonth();
    $active = User::factory()->create();
    $quiet = User::factory()->create();
    spendIn($active, $lastMonth->copy()->addDays(4));
    spendIn($quiet, now());

    $first = app(StatementService::class)->notifyStatementsReady();
    $second = app(StatementService::class)->notifyStatementsReady();

    $notice = UserNotification::query()->where('user_id', $active->id)->latest('id')->first();

    expect($first['notified'])->toBe(1)
        ->and($second['notified'])->toBe(0)
        ->and(UserNotification::query()->where('user_id', $quiet->id)->count())->toBe(0)
        ->and($notice?->title)->toBe("Your {$lastMonth->format('F')} statement is ready")
        ->and($notice?->meta['screen'] ?? null)->toBe('StatementScreen')
        ->and($notice?->meta['params'] ?? null)->toBe(['month' => (int) $lastMonth->month, 'year' => (int) $lastMonth->year]);
});
