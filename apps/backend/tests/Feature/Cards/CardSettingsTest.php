<?php

use App\Models\User;
use App\Models\UserNotification;
use App\Models\VirtualCard;
use App\Services\StrowalletVirtualCardService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * A card's own preferences: name, design, spending caps and alerts, and the alerts they drive.
 */

beforeEach(function () {
    Http::fake();
    $this->user = User::factory()->create();
    $this->card = VirtualCard::query()->create([
        'user_id' => $this->user->id,
        'name' => 'Everyday',
        'holder_name' => 'TEST HOLDER',
        'provider' => 'strowallet',
        'provider_card_id' => 'prov-card-1',
        'status' => 'active',
        'currency' => 'USD',
        'balance' => 100,
    ]);
});

test('card settings are saved and come back with the card', function () {
    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/settings/'.$this->card->id, [
            'card_name' => 'Travel', 'theme' => 'signature', 'daily_limit' => 100, 'monthly_limit' => 1000, 'spend_alerts' => false,
        ])
        ->assertOk()
        ->assertJsonPath('card.name', 'Travel')
        ->assertJsonPath('card.theme', 'signature')
        ->assertJsonPath('card.settings.daily_limit', 100)
        ->assertJsonPath('card.settings.spend_alerts', false)
        ->assertJsonPath('card.settings.decline_alerts', true);

    // Null removes a cap; what is left out stays.
    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/settings/'.$this->card->id, ['daily_limit' => null])
        ->assertOk()
        ->assertJsonPath('settings.daily_limit', null)
        ->assertJsonPath('settings.monthly_limit', 1000);
});

test('a daily cap cannot be above the monthly cap, and others cannot change your card', function () {
    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/settings/'.$this->card->id, ['daily_limit' => 600, 'monthly_limit' => 500])
        ->assertStatus(422);

    $other = User::factory()->create();
    $this->actingAs($other, 'sanctum')
        ->postJson('/api/v1/virtual-card/settings/'.$this->card->id, ['card_name' => 'Mine'])
        ->assertNotFound();
});

test('new card payments alert as the settings ask, and a passed cap warns once', function () {
    $this->card->update(['meta' => [
        'provider_transactions_sync_at' => now()->subHour()->toIso8601String(),
        'settings' => ['daily_limit' => 50, 'spend_alerts' => true, 'decline_alerts' => false],
    ]]);

    $rows = [
        ['id' => 'p1', 'amount' => 40, 'type' => 'debit', 'status' => 'success', 'narrative' => 'Coffee', 'createdAt' => now()->toIso8601String()],
        ['id' => 'p2', 'amount' => 30, 'type' => 'debit', 'status' => 'success', 'narrative' => 'Books', 'createdAt' => now()->toIso8601String()],
        ['id' => 'p3', 'amount' => 9, 'type' => 'debit', 'status' => 'declined', 'narrative' => 'Games', 'createdAt' => now()->toIso8601String()],
    ];
    $this->mock(StrowalletVirtualCardService::class, function ($mock) use ($rows) {
        $mock->shouldReceive('fetchCardTransactions')->andReturn(['success' => true, 'response' => ['card_transactions' => $rows]]);
        $mock->shouldReceive('fetchCardDetails')->andReturn(['success' => true, 'response' => ['card_status' => 'active']]);
    });
    config(['services.strowallet.mode' => 'live']);

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/refresh/'.$this->card->id)->assertOk();
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/refresh/'.$this->card->id)->assertOk();

    $types = UserNotification::query()->where('user_id', $this->user->id)->get()->pluck('meta.type')->filter()->values()->all();
    expect(array_count_values($types)['virtual_card_spend'] ?? 0)->toBe(2)
        ->and($types)->not->toContain('virtual_card_declined')
        ->and(array_count_values($types)['virtual_card_cap_passed'] ?? 0)->toBe(1);
});
