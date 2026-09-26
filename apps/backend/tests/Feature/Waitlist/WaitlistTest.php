<?php

use App\Models\WaitlistEntry;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

it('puts a new email at the back of the line', function () {
    $this->postJson('/api/v1/waitlist', ['email' => 'a@example.com'])->assertCreated();

    $this->postJson('/api/v1/waitlist', ['email' => 'b@example.com'])
        ->assertCreated()
        ->assertJson(['position' => 2, 'total' => 2, 'already_joined' => false])
        // A number the page can do sums with, not a missing value.
        ->assertJsonPath('referrals', 0);
});

it('keeps the first place when the same email joins again', function () {
    $first = $this->postJson('/api/v1/waitlist', ['email' => 'Same@Example.com'])->json();

    $this->postJson('/api/v1/waitlist', ['email' => 'same@example.com'])
        ->assertOk()
        ->assertJson(['referral_code' => $first['referral_code'], 'already_joined' => true]);

    expect(WaitlistEntry::count())->toBe(1);
});

it('moves the referrer up for each friend who joins with their code', function () {
    foreach (range(1, 15) as $i) {
        WaitlistEntry::create(['email' => "early{$i}@example.com", 'referral_code' => "EARLY{$i}"]);
    }
    $me = $this->postJson('/api/v1/waitlist', ['email' => 'me@example.com'])->json();
    expect($me['position'])->toBe(16);

    $this->postJson('/api/v1/waitlist', ['email' => 'friend@example.com', 'ref' => strtolower($me['referral_code'])])
        ->assertCreated();

    $this->getJson("/api/v1/waitlist/{$me['referral_code']}")
        ->assertOk()
        ->assertJson(['position' => 6, 'referrals' => 1, 'total' => 17]);
});

it('ignores an unknown referral code', function () {
    $this->postJson('/api/v1/waitlist', ['email' => 'x@example.com', 'ref' => 'NOPE123'])->assertCreated();

    expect(WaitlistEntry::first()->referred_by)->toBeNull();
});

it('rejects a bad email and an unknown status code', function () {
    $this->postJson('/api/v1/waitlist', ['email' => 'not-an-email'])->assertUnprocessable();
    $this->getJson('/api/v1/waitlist/ZZZZZZZ')->assertNotFound();
});

it('shows only a first name and marks founding members', function () {
    $me = $this->postJson('/api/v1/waitlist', ['email' => 'sophia@example.com', 'name' => 'Sophia Khan'])->json();

    expect($me)->toMatchArray(['first_name' => 'Sophia', 'founding' => true, 'joined_as' => 1]);
    $this->getJson("/api/v1/waitlist/{$me['referral_code']}")
        ->assertJsonMissingPath('email')
        ->assertJson(['first_name' => 'Sophia']);
});

it('reports the live line without revealing who is in it', function () {
    $this->postJson('/api/v1/waitlist', ['email' => 'a@example.com', 'name' => 'Alex Carter']);
    $this->postJson('/api/v1/waitlist', ['email' => 'noah@example.com']);

    $this->getJson('/api/v1/waitlist/stats')
        ->assertOk()
        ->assertExactJson([
            'total' => 2,
            'today' => 2,
            'founding_spots' => 1000,
            'founding_left' => 998,
            'recent' => ['N', 'A'],
        ]);
});
