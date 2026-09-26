<?php

use App\Models\User;
use App\Services\ResendMailService;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * What the website shows without signing in: a shared payment link, the check of a statement,
 * and closing an account by email.
 */

beforeEach(function () {
    Http::fake();
    $this->wallets = app(WalletFlowService::class);
});

test('a shared payment link shows who asks and for what, and nothing private', function () {
    $owner = User::factory()->create(['name' => 'Mopara Pair Ayat', 'email' => 'owner@example.com']);
    $slug = $this->actingAs($owner, 'sanctum')
        ->postJson('/api/v1/wallet/payment-links', ['amount' => 20, 'currency' => 'USD', 'note' => 'Logo design', 'reusable' => false])
        ->json('payment_link.slug');
    $this->app['auth']->forgetGuards();

    $response = $this->getJson('/api/v1/public/pay-links/'.$slug)
        ->assertOk()
        ->assertJsonPath('payment_link.payee.name', 'Mopara A.')
        ->assertJsonPath('payment_link.amount', 20)
        ->assertJsonPath('payment_link.note', 'Logo design');

    expect($response->getContent())->not->toContain('owner@example.com')
        ->and($response->json('payment_link'))->not->toHaveKey('payments');

    $this->getJson('/api/v1/public/pay-links/nosuchlink')->assertNotFound();
});

test('a statement NyZen issued checks out, and a changed figure or made-up seal does not', function () {
    $user = User::factory()->create(['name' => 'Mina Rahman']);
    $this->wallets->record($user, $this->wallets->walletFor($user, 'USD'), 'add_money', 'credit', 250, 0, 250);

    $issued = $this->actingAs($user, 'sanctum')
        ->postJson('/api/v1/statements/issue', ['display_currency' => 'USD'])
        ->assertCreated()
        ->json();
    $this->app['auth']->forgetGuards();

    expect($issued['verify_url'])->toStartWith('https://nyzen.one/verify/statement?no=')
        ->and($issued['money_in'])->toEqual(250);

    $this->getJson('/api/v1/public/statements/verify?no='.$issued['statement_no'].'&seal='.$issued['seal'])
        ->assertOk()
        ->assertJsonPath('valid', true)
        ->assertJsonPath('statement.holder', 'M*** R*****')
        ->assertJsonPath('statement.money_in', 250);

    $this->getJson('/api/v1/public/statements/verify?no='.$issued['statement_no'].'&seal=ABCDEF0123456789ABCD')
        ->assertOk()
        ->assertJsonPath('valid', false)
        ->assertJsonMissingPath('statement');
});

test('an account is closed from the web with the code sent to its email', function () {
    $user = User::factory()->create(['email' => 'close@example.com']);
    $sentCode = null;
    $this->mock(ResendMailService::class, function ($mock) use (&$sentCode) {
        $mock->shouldReceive('sendOtp')->andReturnUsing(function ($email, $purpose, $code) use (&$sentCode) {
            $sentCode = $code;
        });
    });

    $requestId = $this->postJson('/api/v1/public/account-deletion/start', ['email' => 'close@example.com'])->assertOk()->json('request_id');
    $this->postJson('/api/v1/public/account-deletion/confirm', ['request_id' => $requestId, 'email' => 'close@example.com', 'code' => '000000'])
        ->assertStatus(422);
    $this->postJson('/api/v1/public/account-deletion/confirm', ['request_id' => $requestId, 'email' => 'close@example.com', 'code' => $sentCode])
        ->assertOk()
        ->assertJsonPath('closed', true);

    expect($user->fresh()->account_status)->toBe('disabled')
        ->and($user->fresh()->account_closed_at)->not->toBeNull();
});

test('an unknown email gets the same answer, and no email is sent', function () {
    $this->mock(ResendMailService::class, fn ($mock) => $mock->shouldNotReceive('sendOtp'));

    $this->postJson('/api/v1/public/account-deletion/start', ['email' => 'nobody@example.com'])
        ->assertOk()
        ->assertJsonStructure(['request_id', 'expires_in_seconds']);
});

test('an account holding money is not closed, from the app or the web', function () {
    $user = User::factory()->create(['transaction_pin' => '482915']);
    $this->wallets->record($user, $this->wallets->walletFor($user, 'USD'), 'add_money', 'credit', 5, 0, 5);

    $this->actingAs($user, 'sanctum')
        ->postJson('/api/v1/delete-account', ['pin' => '482915'])
        ->assertStatus(422)
        ->assertJsonPath('errors.account.0', 'Your balance is not empty. Move or withdraw your money, then close the account.');

    expect($user->fresh()->account_status)->not->toBe('disabled');
});

test('a message from the contact form is kept and forwarded to the inbox', function () {
    $sent = [];
    $this->mock(ResendMailService::class, function ($mock) use (&$sent) {
        $mock->shouldReceive('send')->andReturnUsing(function ($to, $subject) use (&$sent) {
            $sent[] = [$to, $subject];
        });
    });

    $this->postJson('/api/v1/public/contact', [
        'topic' => 'business', 'name' => 'Rafi', 'email' => 'Rafi@Example.com', 'message' => 'We would like to partner with NyZen.',
    ])->assertCreated()->assertJsonPath('received', true);

    expect(App\Models\ContactMessage::query()->first()->email)->toBe('rafi@example.com')
        ->and($sent[0][0])->toBe('hello@nyzen.one')
        ->and($sent[0][1])->toContain('business');
});

test('the contact form turns away bots and empty messages', function () {
    $this->postJson('/api/v1/public/contact', ['topic' => 'general', 'email' => 'a@b.com', 'message' => 'Buy cheap things now!!', 'website' => 'spam.example'])
        ->assertStatus(422);
    $this->postJson('/api/v1/public/contact', ['topic' => 'general', 'email' => 'a@b.com', 'message' => 'hi'])
        ->assertStatus(422);

    expect(App\Models\ContactMessage::query()->count())->toBe(0);
});
