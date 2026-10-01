<?php

use App\Models\KycSubmission;
use App\Models\StrowalletCardholder;
use App\Models\User;
use App\Services\StrowalletCardholderService;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * A card's owner is registered at Strowallet as a card holder, once, from what NyZen already
 * verified, and before any money moves.
 */

beforeEach(function () {
    config([
        'services.cards.provider' => 'strowallet',
        'services.strowallet.public_key' => 'pub_test',
        'services.strowallet.mode' => 'live',
        'services.didit.api_key' => 'didit_test',
        'services.didit.environment' => 'live',
    ]);
    $this->user = User::factory()->identityVerified()->create([
        'firstname' => 'Mopara Pair', 'lastname' => 'Ayat', 'phone' => '+8801924115550', 'country_code' => 'BD',
        'address' => '14 Gulshan Avenue', 'city' => 'Dhaka', 'state' => 'Dhaka', 'zip' => '1212', 'date_of_birth' => '1995-01-20',
    ]);
    KycSubmission::query()->where('user_id', $this->user->id)->update(['provider_session_id' => 'sess-1', 'document_type' => 'P', 'document_number' => 'A1234567']);

    $this->sent = null;
    $this->existing = false;
    Http::fake(function ($request) {
        $url = $request->url();
        if (str_contains($url, 'didit') || str_contains($url, '/decision')) {
            return Http::response(['id_verifications' => [[
                'document_type' => 'Passport', 'document_number' => 'A1234567', 'date_of_birth' => '1995-01-20',
                'first_name' => 'MOPARA PAIR', 'last_name' => 'AYAT',
                'front_image' => 'https://didit.example/front.jpg', 'portrait_image' => 'https://didit.example/face.jpg',
            ]], 'liveness_checks' => [['reference_image' => 'https://didit.example/selfie.jpg']]]);
        }
        if (str_contains($url, 'getcardholder')) {
            return $this->existing
                ? Http::response(['success' => true, 'data' => ['cardUserId' => 'cu-existing', 'customerEmail' => $this->user->email]])
                : Http::response(['success' => false, 'message' => 'Cardholder not found'], 404);
        }
        if (str_contains($url, 'create-user')) {
            $this->sent = $request->data();

            return Http::response(['success' => true, 'response' => ['cardUserId' => 'cu-1', 'customerId' => 'cust-1']]);
        }

        return Http::response(['success' => false], 404);
    });
});

test('the owner is registered from their profile and verified identity', function () {
    $holder = app(StrowalletCardholderService::class)->ensureFor($this->user);

    expect($holder->status)->toBe('registered')
        ->and($holder->card_user_id)->toBe('cu-1')
        ->and($this->sent)->toMatchArray([
            'customerEmail' => strtolower($this->user->email),
            'firstName' => 'MOPARA PAIR',
            'lastName' => 'AYAT',
            'phoneNumber' => '8801924115550',
            'dateOfBirth' => '1995-01-20',
            'idType' => 'PASSPORT',
            'idNumber' => 'A1234567',
            'idImage' => 'https://didit.example/front.jpg',
            'userPhoto' => 'https://didit.example/selfie.jpg',
            'line1' => '14 Gulshan Avenue',
            'houseNumber' => '14',
            'city' => 'Dhaka',
            'zipCode' => '1212',
        ]);
});

test('an owner registered once is not registered again', function () {
    $service = app(StrowalletCardholderService::class);
    $service->ensureFor($this->user);
    $this->sent = null;

    $service->ensureFor($this->user);

    expect($this->sent)->toBeNull()
        ->and(StrowalletCardholder::query()->count())->toBe(1);
});

test('an owner Strowallet already knows is taken as registered', function () {
    $this->existing = true;

    $holder = app(StrowalletCardholderService::class)->ensureFor($this->user);

    expect($holder->card_user_id)->toBe('cu-existing')
        ->and($this->sent)->toBeNull();
});

test('a profile missing its address stops the card order before anything is charged', function () {
    $this->user->forceFill(['address' => null, 'city' => null, 'zip' => null])->save();
    $wallets = app(WalletFlowService::class);
    $wallets->record($this->user, $wallets->walletFor($this->user, 'USD'), 'add_money', 'credit', 100, 0, 100);

    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/store', ['prefund_amount' => 10])
        ->assertStatus(422)
        ->assertJsonFragment(['Add your address, city, postcode to your profile, then order the card again.']);

    expect($wallets->displayBalance($wallets->walletFor($this->user, 'USD'), 'USD'))->toBe(100.0)
        ->and($this->sent)->toBeNull();
});
