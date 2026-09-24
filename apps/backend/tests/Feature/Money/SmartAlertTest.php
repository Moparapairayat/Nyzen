<?php

use App\Models\Transaction;
use App\Models\User;
use App\Models\UserNotification;
use App\Models\Wallet;
use App\Services\SmartAlertService;
use App\Services\UserNotificationService;
use Illuminate\Support\Carbon;

/** Saves notification preferences for a user. */
function preferAlerts(User $user, array $preferences): void
{
    app(UserNotificationService::class)->settingsFor($user)->update(['preferences' => $preferences]);
}

/** An unsaved debit, enough for the alert rules to read. */
function alertDebit(float $amount, string $status = 'success'): Transaction
{
    return new Transaction([
        'tx_ref' => 'TXTEST'.random_int(1000, 9999),
        'type' => 'bill_pay',
        'direction' => 'debit',
        'amount' => $amount,
        'net_amount' => $amount,
        'currency' => 'USD',
        'status' => $status,
    ]);
}

function alertTypes(User $user): array
{
    return UserNotification::query()->where('user_id', $user->id)->get()
        ->map(fn ($row) => $row->meta['type'] ?? null)->all();
}

test('a payment over the chosen amount raises a large payment alert', function () {
    $user = User::factory()->create();
    preferAlerts($user, ['large_payment' => ['enabled' => true, 'threshold' => 50, 'currency' => 'USD']]);

    app(SmartAlertService::class)->afterMovement($user, alertDebit(60), null);
    app(SmartAlertService::class)->afterMovement($user, alertDebit(20), null);
    app(SmartAlertService::class)->afterMovement($user, alertDebit(80, 'failed'), null);

    expect(alertTypes($user))->toBe(['large_payment']);
});

test('the low balance alert fires once, when the balance crosses the line', function () {
    $user = User::factory()->create();
    preferAlerts($user, ['low_balance' => ['enabled' => true, 'threshold' => 25, 'currency' => 'USD']]);

    $crossing = new Wallet(['currency' => 'USD', 'balance' => '20.00']);
    $alreadyLow = new Wallet(['currency' => 'USD', 'balance' => '10.00']);

    app(SmartAlertService::class)->afterMovement($user, alertDebit(10), $crossing);   // 30 -> 20: crosses
    app(SmartAlertService::class)->afterMovement($user, alertDebit(10), $alreadyLow); // 20 -> 10: already below

    expect(alertTypes($user))->toBe(['low_balance']);
});

test('nothing fires when the alerts are off', function () {
    $user = User::factory()->create();

    app(SmartAlertService::class)->afterMovement($user, alertDebit(5000), new Wallet(['currency' => 'USD', 'balance' => '1.00']));

    expect(alertTypes($user))->toBe([]);
});

test('quiet hours wrap past midnight in the person\'s own time zone', function () {
    $user = User::factory()->create();
    preferAlerts($user, ['quiet_hours' => ['enabled' => true, 'from' => '22:00', 'to' => '07:00', 'tz' => 'Asia/Dhaka']]);
    $service = app(UserNotificationService::class);
    $settings = $service->settingsFor($user)->fresh();

    // Dhaka is UTC+6.
    expect($service->inQuietHours($settings, Carbon::parse('2026-09-23 17:30:00', 'UTC')))->toBeTrue()  // 23:30
        ->and($service->inQuietHours($settings, Carbon::parse('2026-09-23 00:30:00', 'UTC')))->toBeTrue()  // 06:30
        ->and($service->inQuietHours($settings, Carbon::parse('2026-09-23 06:00:00', 'UTC')))->toBeFalse(); // 12:00
});

test('the settings screen can save and read back detailed preferences', function () {
    $user = User::factory()->create();

    $this->actingAs($user, 'sanctum')->postJson('/api/v1/notification/settings', [
        'push_enabled' => true,
        'channels' => ['money' => ['push' => false, 'email' => true], 'security' => ['push' => false, 'email' => false]],
        'quiet_hours' => ['enabled' => true, 'from' => '23:00', 'to' => '06:30', 'tz' => 'Asia/Dhaka'],
        'large_payment' => ['enabled' => true, 'threshold' => 250, 'currency' => 'USD'],
    ])->assertOk()
        ->assertJsonPath('channels.money.push', false)
        ->assertJsonPath('channels.security.push', true)
        ->assertJsonPath('quiet_hours.from', '23:00')
        ->assertJsonPath('large_payment.threshold', 250);
});
