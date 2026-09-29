<?php

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * Home greets people by the first name they gave, all of it: "Mopara Pair" is one first name,
 * not "Mopara" and the rest.
 */

beforeEach(fn () => Http::fake());

it('keeps a first name of two words whole', function () {
    $user = User::factory()->create(['name' => 'MOPARA PAIR AYAT', 'firstname' => 'MOPARA PAIR', 'lastname' => 'AYAT']);

    $this->actingAs($user, 'sanctum')->getJson('/api/v1/dashboard')
        ->assertOk()
        ->assertJsonPath('user.firstname', 'MOPARA PAIR')
        ->assertJsonPath('user.lastname', 'AYAT');
});

it('splits the full name for an account without first and last names', function () {
    $user = User::factory()->create(['name' => 'Mina Rahman Chowdhury', 'firstname' => '', 'lastname' => null]);

    $this->actingAs($user, 'sanctum')->getJson('/api/v1/dashboard')
        ->assertOk()
        ->assertJsonPath('user.firstname', 'Mina')
        ->assertJsonPath('user.lastname', 'Rahman Chowdhury');
});
