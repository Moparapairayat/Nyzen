<?php

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

test('a customer joins the physical card waitlist once and sees their place', function () {
    $first = User::factory()->create(['city' => 'Dhaka', 'country_code' => 'BD']);
    $second = User::factory()->create(['city' => 'Chattogram', 'country_code' => 'BD']);

    $this->actingAs($first, 'sanctum')->getJson('/api/v1/physical-card/waitlist')
        ->assertOk()
        ->assertJsonPath('joined', false)
        ->assertJsonPath('position', null);

    $this->actingAs($first, 'sanctum')->postJson('/api/v1/physical-card/waitlist')
        ->assertOk()
        ->assertJsonPath('joined', true)
        ->assertJsonPath('position', 1)
        ->assertJsonPath('city', 'Dhaka');

    $this->actingAs($second, 'sanctum')->postJson('/api/v1/physical-card/waitlist', ['city' => 'Sylhet'])
        ->assertOk()
        ->assertJsonPath('position', 2)
        ->assertJsonPath('city', 'Sylhet')
        ->assertJsonPath('total', 2);

    // Joining again keeps the place.
    $this->actingAs($first, 'sanctum')->postJson('/api/v1/physical-card/waitlist')
        ->assertJsonPath('position', 1)
        ->assertJsonPath('total', 2);
});

test('leaving the waitlist moves everyone behind up', function () {
    $first = User::factory()->create();
    $second = User::factory()->create();
    $this->actingAs($first, 'sanctum')->postJson('/api/v1/physical-card/waitlist');
    $this->actingAs($second, 'sanctum')->postJson('/api/v1/physical-card/waitlist');

    $this->actingAs($first, 'sanctum')->deleteJson('/api/v1/physical-card/waitlist')
        ->assertOk()
        ->assertJsonPath('joined', false);

    $this->actingAs($second, 'sanctum')->getJson('/api/v1/physical-card/waitlist')
        ->assertJsonPath('position', 1)
        ->assertJsonPath('total', 1);
});

test('the waitlist needs a signed-in customer', function () {
    $this->postJson('/api/v1/physical-card/waitlist')->assertUnauthorized();
});
