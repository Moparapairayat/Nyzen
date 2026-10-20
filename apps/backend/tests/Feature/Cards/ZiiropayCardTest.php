<?php

use App\Models\Cardholder;
use App\Models\KycSubmission;
use App\Models\User;
use App\Models\VirtualCard;
use App\Models\VirtualCardTransaction;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * Cards from ZiiroPay: a few questions answered once, a card KYC that ZiiroPay approves in its
 * own time, NFC cards ordered with the approved customer id, and withdrawals that reach the
 * wallet only once ZiiroPay confirms them, for what it actually returned.
 */

beforeEach(function () {
    config([
        'services.ziiropay.public_key' => 'ziiro_test',
        'services.ziiropay.mode' => 'live',
        'services.ziiropay.base_url' => 'https://ziiropay.test/api',
        'services.didit.api_key' => 'didit_test',
        'services.didit.environment' => 'live',
        'services.cards.issue_fee' => 10,
    ]);
    $this->user = User::factory()->identityVerified()->create([
        'firstname' => 'Mopara Pair', 'lastname' => 'Ayat', 'phone' => '01924115550', 'country_code' => 'BD',
        'address' => '14 Gulshan Avenue', 'city' => 'Dhaka', 'state' => 'Dhaka', 'zip' => '1212', 'date_of_birth' => '1995-01-20',
        'transaction_pin' => '482915',
    ]);
    KycSubmission::query()->where('user_id', $this->user->id)->update(['provider_session_id' => 'sess-1', 'document_type' => 'P', 'document_number' => 'A1234567']);
    \App\Models\Country::query()->updateOrCreate(['code' => 'BD'], ['name' => 'Bangladesh', 'dial_code' => '+880', 'is_active' => true]);
    $this->wallets = app(WalletFlowService::class);
    $this->wallets->record($this->user, $this->wallets->walletFor($this->user, 'USD'), 'add_money', 'credit', 100, 0, 100);

    $this->kycSent = null;
    $this->kycStatus = 'pending';
    $this->cardOrdered = null;
    $this->oneTimeOrdered = null;
    $this->oneTimePaused = false;
    $this->history = [];
    $this->unreachable = [];
    $this->detailStatus = 'active';
    $this->detailBalance = '30.00';
    $this->detailMissing = false;
    $this->newCardStatus = 'pending';
    $this->createRefusal = null;
    $this->accountBalance = '500.00';
    $this->asked = [];
    Http::fake(function ($request) {
        $url = $request->url();
        $this->asked[] = $url;
        foreach ($this->unreachable as $path) {
            if (str_contains($url, $path)) {
                throw new Illuminate\Http\Client\ConnectionException('cURL error 28: Operation timed out');
            }
        }
        if (str_contains($url, '/decision')) {
            return Http::response(['id_verifications' => [[
                'document_type' => 'Passport', 'document_number' => 'A1234567', 'date_of_birth' => '1995-01-20',
                'first_name' => 'MOPARA PAIR', 'last_name' => 'AYAT', 'front_image' => 'https://didit.example/front.jpg',
            ]]]);
        }
        if (str_contains($url, 'didit.example/front.jpg')) {
            return Http::response('JPEGBYTES');
        }
        if (str_contains($url, '/bitvcard/cardkycstatus')) {
            return Http::response(['success' => true, 'data' => ['status' => $this->kycStatus, 'customer_id' => 'cust-77']]);
        }
        if (str_contains($url, '/bitvcard/cardkyc')) {
            $this->kycSent = $request->data();

            return Http::response(['success' => true, 'data' => ['reference' => 'ZIIR_KYC_1', 'customer_id' => 'cust-77', 'status' => 'pending']]);
        }
        if (str_contains($url, '/bitvcard/create_litecard')) {
            $this->oneTimeOrdered = $request->data();
            if ($this->oneTimePaused) {
                return Http::response(['success' => false, 'message' => 'Card creation is temporarily unavailable. Please use a reloadable card for now.'], 400);
            }

            return Http::response(['success' => true, 'message' => 'Card creation in progress', 'response' => ['card_id' => 'card_lite1', 'card_status' => 'processing', 'card_brand' => 'mastercard', 'reference' => 'LITE_1']]);
        }
        if (str_contains($url, '/wallet/balance/USD')) {
            return Http::response(['balance' => $this->accountBalance]);
        }
        if (str_contains($url, '/bitvcard/create-nfc-card') && $this->createRefusal !== null) {
            return Http::response(['success' => false, 'message' => $this->createRefusal], 400);
        }
        if (str_contains($url, '/bitvcard/create-nfc-card')) {
            $this->cardOrdered = $request->data();

            return Http::response(['success' => true, 'response' => ['card_id' => 'nfc-1', 'card_status' => $this->newCardStatus, 'card_brand' => 'visa', 'reference' => 'CARD_1']]);
        }
        if (str_contains($url, '/bitvcard/fetch-nfccard-detail')) {
            if ($this->detailMissing) {
                return Http::response(['success' => false, 'message' => 'Card not found'], 404);
            }

            return Http::response(['success' => true, 'response' => ['card_detail' => ['card_id' => 'nfc-1', 'card_status' => $this->detailStatus, 'balance' => $this->detailBalance, 'last4' => '3351', 'card_number' => '4865530012343351', 'cvv' => '512', 'expiry' => '04/2029']]]);
        }
        if (str_contains($url, '/bitvcard/fund-withdraw-nfccard')) {
            return Http::response(['success' => true, 'response' => ['card_id' => 'nfc-1', 'type' => $request['type'], 'reference' => 'card_wd_1', 'status' => 'pending']]);
        }
        if (str_contains($url, '/bitvcard/cards/terminate')) {
            return Http::response(['success' => true, 'message' => 'Card termination request has been initiated successfully.']);
        }
        if (str_contains($url, '/bitvcard/nfc-cards/status')) {
            return Http::response(['success' => true, 'response' => ['card_id' => 'nfc-1', 'status' => $request['status'] ?? 'frozen']]);
        }
        if (str_contains($url, '/bitvcard/nfc-card-transactions')) {
            return Http::response(['success' => true, 'response' => ['card_transactions' => $this->history]]);
        }

        return Http::response(['success' => false], 404);
    });
});

function usdLeft($test): float
{
    return $test->wallets->displayBalance($test->wallets->walletFor($test->user, 'USD'), 'USD');
}

function answerCardQuestions($test)
{
    return $test->actingAs($test->user, 'sanctum')->postJson('/api/v1/virtual-card/profile', [
        'occupation' => 'Software developer', 'employment_status' => 'self_employed', 'account_purpose' => 'online_payments',
        'annual_income' => 24000, 'monthly_volume' => 1000, 'place_of_birth' => 'Dhaka',
    ]);
}

test('a card order first asks the card profile questions, and charges nothing', function () {
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/store', ['prefund_amount' => 5])
        ->assertStatus(422)
        ->assertJsonPath('reason_code', 'CARD_PROFILE_REQUIRED');

    expect(usdLeft($this))->toBe(100.0);
});

test('answering sends the card KYC at once, in the shape ZiiroPay asks for', function () {
    answerCardQuestions($this)->assertOk()->assertJsonPath('state', 'in_review');

    expect($this->kycSent)->toMatchArray([
        'first_name' => 'MOPARA PAIR', 'last_name' => 'AYAT', 'id_type' => 'passport', 'id_number' => 'A1234567',
        'id_front_image' => base64_encode('JPEGBYTES'), 'country' => 'BGD', 'dial_code' => '+880', 'phone_number' => '8801924115550',
        'date_of_birth' => '1995-01-20', 'postal_code' => '1212', 'occupation' => 'Software developer',
        'employment_status' => 'self_employed', 'annual_salary' => 24000, 'expected_monthly_volume' => 1000,
    ]);
});

test('while ZiiroPay is still checking, a card order waits and charges nothing', function () {
    answerCardQuestions($this);

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/store', ['prefund_amount' => 5])
        ->assertStatus(422)
        ->assertJsonPath('reason_code', 'CARD_KYC_PENDING');

    expect(usdLeft($this))->toBe(100.0);
});

test('once approved, the card is ordered with the approved customer id', function () {
    answerCardQuestions($this);
    $this->kycStatus = 'approved';
    Cardholder::query()->update(['kyc_checked_at' => now()->subMinutes(10)]);
    $this->artisan('cards:sync-pending')->assertSuccessful();
    expect(Cardholder::query()->value('status'))->toBe('registered');

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/store', ['prefund_amount' => 5])->assertSuccessful();

    expect($this->cardOrdered)->toMatchArray(['customer_id' => 'cust-77', 'amount' => '5.00'])
        ->and(VirtualCard::query()->value('provider_card_id'))->toBe('nfc-1')
        ->and(usdLeft($this))->toBe(85.0);
});

test('a withdrawal reaches the wallet only once ZiiroPay confirms it, for what it returned', function () {
    $card = VirtualCard::query()->create([
        'user_id' => $this->user->id, 'name' => 'Everyday', 'holder_name' => 'MOPARA PAIR AYAT', 'provider' => 'ziiropay',
        'provider_card_id' => 'nfc-1', 'status' => 'active', 'currency' => 'USD', 'balance' => 30,
    ]);

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/withdraw/'.$card->id, ['amount' => 20, 'pin' => '482915'])
        ->assertOk()
        ->assertJsonPath('pending', true);
    expect(usdLeft($this))->toBe(100.0)
        ->and(VirtualCardTransaction::query()->value('status'))->toBe('pending');

    config(['services.ziiropay.webhook_token' => 'hook-1']);
    $this->history = [['id' => 'h1', 'reference' => 'card_wd_1', 'amount' => '20', 'type' => 'debit', 'status' => 'success']];
    $hook = ['event' => 'virtualcard.withdrawal.success', 'cardId' => 'nfc-1', 'reference' => 'card_wd_1', 'amount' => '20', 'fee' => '1.60', 'credited' => '18.40'];
    $this->postJson('/api/v1/webhooks/ziiropay/hook-1', $hook)->assertOk();
    $this->postJson('/api/v1/webhooks/ziiropay/hook-1', $hook)->assertOk();

    expect(usdLeft($this))->toBe(118.4)
        ->and(VirtualCardTransaction::query()->where('type', 'withdraw')->value('status'))->toBe('completed');
});

test('a withdrawal ZiiroPay has not finished stays pending', function () {
    $card = VirtualCard::query()->create([
        'user_id' => $this->user->id, 'name' => 'Everyday', 'holder_name' => 'X', 'provider' => 'ziiropay',
        'provider_card_id' => 'nfc-1', 'status' => 'active', 'currency' => 'USD', 'balance' => 30,
    ]);
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/withdraw/'.$card->id, ['amount' => 20, 'pin' => '482915'])->assertOk();

    $this->artisan('cards:sync-pending')->assertSuccessful();

    expect(usdLeft($this))->toBe(100.0)
        ->and(VirtualCardTransaction::query()->value('status'))->toBe('pending');
});

function holdCards($test, int $count, string $status = 'active'): void
{
    foreach (range(1, $count) as $n) {
        VirtualCard::query()->create([
            'user_id' => $test->user->id, 'name' => "Card {$n}", 'holder_name' => 'X', 'provider' => 'ziiropay',
            'provider_card_id' => "held-{$status}-{$n}", 'status' => $status, 'currency' => 'USD', 'balance' => 0,
        ]);
    }
}

test('a fourth card is turned away before anything is charged', function () {
    holdCards($this, 3);

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/store', ['prefund_amount' => 5])
        ->assertStatus(422)
        ->assertJsonPath('reason_code', 'CARD_LIMIT_REACHED')
        ->assertJsonPath('card_limit.max', 3);

    expect(usdLeft($this))->toBe(100.0)
        ->and($this->cardOrdered)->toBeNull();
});

test('closed and failed cards do not count toward the limit', function () {
    holdCards($this, 2);
    holdCards($this, 2, 'canceled');
    holdCards($this, 1, 'failed');

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/store', ['prefund_amount' => 5])
        ->assertStatus(422)
        ->assertJsonPath('reason_code', 'CARD_PROFILE_REQUIRED');
});

test('the card list says how many cards are held and how many are allowed', function () {
    holdCards($this, 2);
    holdCards($this, 1, 'canceled');

    $this->actingAs($this->user, 'sanctum')->getJson('/api/v1/virtual-card/list')
        ->assertOk()
        ->assertJsonPath('card_limit.max', 3)
        ->assertJsonPath('card_limit.active', 2);
});

test('a closed card stays closed when the list is refreshed, though ZiiroPay only froze it', function () {
    holdCards($this, 1, 'canceled');

    $this->actingAs($this->user, 'sanctum')->getJson('/api/v1/virtual-card/list?sync=1')->assertOk();

    expect(VirtualCard::query()->value('status'))->toBe('canceled');
});

test('in sandbox, an identity with no ID document on file is sent with a test ID', function () {
    config(['services.ziiropay.mode' => 'sandbox']);
    KycSubmission::query()->where('user_id', $this->user->id)->update(['provider_session_id' => null, 'document_type' => null, 'document_number' => null]);

    answerCardQuestions($this)->assertOk();

    expect($this->kycSent['id_number'])->toStartWith('SANDBOX')
        ->and($this->kycSent['id_type'])->toBe('national_id')
        ->and($this->kycSent['id_front_image'])->not->toBe('');
});

test('live, an identity with no ID document on file is never sent, and the customer is told why', function () {
    KycSubmission::query()->where('user_id', $this->user->id)->update(['provider_session_id' => null, 'document_type' => null, 'document_number' => null]);

    answerCardQuestions($this)->assertOk()
        ->assertJsonPath('state', 'answered')
        ->assertJsonPath('message', fn ($message) => str_contains((string) $message, 'ID number'));

    expect($this->kycSent)->toBeNull();
});

function orderOneTimeCard($test, float $amount = 20, string $network = 'mastercard')
{
    return $test->actingAs($test->user, 'sanctum')->postJson('/api/v1/virtual-card/store', [
        'kind' => 'one_time', 'prefund_amount' => $amount, 'network' => $network,
    ]);
}

test('while one-time cards are switched off, an order is turned away and nothing is charged', function () {
    orderOneTimeCard($this)->assertStatus(422)->assertJsonPath('reason_code', 'ONE_TIME_UNAVAILABLE');

    expect(usdLeft($this))->toBe(100.0)
        ->and($this->oneTimeOrdered)->toBeNull();
});

test('a one-time card needs no card profile, and costs its amount plus 3 USD + 2%', function () {
    config(['services.cards.one_time.enabled' => true]);

    orderOneTimeCard($this, 20)->assertSuccessful()->assertJsonPath('card.reloadable', false);

    // 20 on the card, 3 + 2% of 20 = 3.40 to make it.
    expect(usdLeft($this))->toBe(76.6)
        ->and($this->oneTimeOrdered)->toMatchArray(['amount' => '20.00', 'brand' => 'MASTERCARD', 'name_on_card' => 'MOPARA PAIR AYAT', 'id_number' => 'A1234567', 'id_type' => 'passport'])
        ->and($this->kycSent)->toBeNull()
        ->and(VirtualCard::query()->value('kind'))->toBe('one_time');
});

test('a one-time card ZiiroPay refuses costs nothing', function () {
    config(['services.cards.one_time.enabled' => true]);
    $this->oneTimePaused = true;

    orderOneTimeCard($this)->assertStatus(422);

    expect(usdLeft($this))->toBe(100.0)
        ->and(VirtualCard::query()->count())->toBe(0);
});

test('a one-time card is loaded within its limits, and can never be topped up', function () {
    config(['services.cards.one_time.enabled' => true]);
    orderOneTimeCard($this, 2)->assertStatus(422)->assertJsonValidationErrors('prefund_amount');
    orderOneTimeCard($this, 5000)->assertStatus(422)->assertJsonValidationErrors('prefund_amount');

    orderOneTimeCard($this, 10)->assertSuccessful();
    $card = VirtualCard::query()->firstOrFail();

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/add/fund/'.$card->id, ['amount' => 5, 'pin' => '482915'])
        ->assertStatus(422);
});

test('one-time cards have their own limit, apart from the three reloadable ones', function () {
    config(['services.cards.one_time.enabled' => true, 'services.cards.one_time.max_per_customer' => 2]);
    holdCards($this, 3);

    orderOneTimeCard($this, 10)->assertSuccessful();
    orderOneTimeCard($this, 10)->assertSuccessful();
    orderOneTimeCard($this, 10)->assertStatus(422)->assertJsonPath('reason_code', 'CARD_LIMIT_REACHED');

    $this->actingAs($this->user, 'sanctum')->getJson('/api/v1/virtual-card/list')
        ->assertJsonPath('card_limit.active', 3)
        ->assertJsonPath('one_time.active', 2)
        ->assertJsonPath('one_time.max', 2);
});

test('in sandbox, a one-time card can be simulated while ZiiroPay has them paused', function () {
    config(['services.cards.one_time.enabled' => true, 'services.cards.one_time.simulate_in_sandbox' => true, 'services.ziiropay.mode' => 'sandbox']);
    $this->oneTimePaused = true;

    orderOneTimeCard($this, 20)->assertSuccessful();

    expect($this->oneTimeOrdered)->toBeNull()
        ->and(VirtualCard::query()->value('provider_card_id'))->toStartWith('sim_lite_')
        ->and(usdLeft($this))->toBe(76.6);
});

test('live, a one-time card is never simulated', function () {
    config(['services.cards.one_time.enabled' => true, 'services.cards.one_time.simulate_in_sandbox' => true]);
    $this->oneTimePaused = true;

    orderOneTimeCard($this, 20)->assertStatus(422);

    expect(VirtualCard::query()->count())->toBe(0)
        ->and(usdLeft($this))->toBe(100.0);
});

test('a reloadable card is first loaded with at least 4 USD, and costs 6 USD to make', function () {
    config(['services.cards.issue_fee' => 6, 'services.cards.first_top_up' => 4]);
    answerCardQuestions($this);
    $this->kycStatus = 'approved';
    Cardholder::query()->update(['kyc_checked_at' => now()->subMinutes(10)]);
    $this->artisan('cards:sync-pending')->assertSuccessful();

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/store', ['prefund_amount' => 3])
        ->assertStatus(422)
        ->assertJsonValidationErrors('prefund_amount');
    expect(usdLeft($this))->toBe(100.0);

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/store', ['prefund_amount' => 4])->assertSuccessful();
    expect(usdLeft($this))->toBe(90.0);
});

function aCard($test, float $balance = 30): VirtualCard
{
    return VirtualCard::query()->create([
        'user_id' => $test->user->id, 'name' => 'Everyday', 'holder_name' => 'X', 'provider' => 'ziiropay',
        'provider_card_id' => 'nfc-1', 'status' => 'active', 'currency' => 'USD', 'balance' => $balance,
    ]);
}

test('the card number and security code are never kept, though the customer can still see them', function () {
    $card = aCard($this);

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/confidential/'.$card->id, ['pin' => '482915'])
        ->assertOk()
        ->assertJsonPath('card.cvv', '512');
    $this->actingAs($this->user, 'sanctum')->getJson('/api/v1/virtual-card/list?sync=1')->assertOk();

    $stored = json_encode(VirtualCard::query()->value('meta'));
    expect($stored)->not->toContain('4865530012343351')
        ->and($stored)->not->toContain('"cvv"')
        ->and($stored)->toContain('3351');
});

test('card numbers kept by earlier versions are taken out', function () {
    $card = aCard($this);
    $card->update(['meta' => ['provider_payload_last' => ['response' => ['card_detail' => ['card_number' => '4865530012343351', 'cvv' => '512', 'last4' => '3351']]]]]);

    (include database_path('migrations/2026_10_11_000000_scrub_card_numbers_from_card_records.php'))->up();

    expect(data_get($card->fresh()->meta, 'provider_payload_last.response.card_detail'))->toBe(['last4' => '3351']);
});

test('a card order the card partner does not answer is paid back in full', function () {
    config(['services.cards.one_time.enabled' => true]);
    $this->unreachable = ['/bitvcard/create_litecard'];

    orderOneTimeCard($this, 20)->assertStatus(422);

    expect(usdLeft($this))->toBe(100.0)
        ->and(VirtualCard::query()->count())->toBe(0);
});

test('a top-up the card partner does not answer stays paid, and is loaded once its history shows it', function () {
    config(['services.cards.fund_fee_fixed' => 0, 'services.cards.fund_fee_percent' => 0]);
    $card = aCard($this, 0);
    $this->unreachable = ['/bitvcard/fund-withdraw-nfccard'];

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/add/fund/'.$card->id, ['amount' => 20, 'pin' => '482915'])
        ->assertStatus(202)
        ->assertJsonPath('pending', true);
    expect(usdLeft($this))->toBe(80.0)
        ->and(VirtualCardTransaction::query()->value('status'))->toBe('pending');

    // Not in the history yet: still waiting, nothing given back.
    $this->artisan('cards:sync-pending')->assertSuccessful();
    expect(VirtualCardTransaction::query()->value('status'))->toBe('pending');

    $this->history = [['id' => 'h9', 'reference' => 'card_fund_9', 'amount' => '20', 'type' => 'credit', 'status' => 'success', 'created_at' => now()->toIso8601String()]];
    $this->artisan('cards:sync-pending')->assertSuccessful();
    $this->artisan('cards:sync-pending')->assertSuccessful();

    expect(VirtualCardTransaction::query()->where('type', 'top_up')->value('status'))->toBe('completed')
        ->and((float) $card->fresh()->balance)->toBe(20.0)
        ->and(usdLeft($this))->toBe(80.0);
});

test('an unconfirmed top-up still unmatched after two hours goes to a person, not back to the wallet', function () {
    config(['services.cards.fund_fee_fixed' => 0, 'services.cards.fund_fee_percent' => 0]);
    $card = aCard($this, 0);
    $this->unreachable = ['/bitvcard/fund-withdraw-nfccard'];
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/add/fund/'.$card->id, ['amount' => 20, 'pin' => '482915'])->assertStatus(202);

    $this->travel(3)->hours();
    $this->artisan('cards:sync-pending')->assertSuccessful();

    expect(VirtualCardTransaction::query()->value('status'))->toBe('review')
        ->and(usdLeft($this))->toBe(80.0);
});

test('a withdrawal the card partner does not answer pays the wallet only once its history shows it', function () {
    $card = aCard($this);
    $this->unreachable = ['/bitvcard/fund-withdraw-nfccard'];

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/withdraw/'.$card->id, ['amount' => 20, 'pin' => '482915'])
        ->assertStatus(202)
        ->assertJsonPath('pending', true);
    expect(usdLeft($this))->toBe(100.0);

    // A card payment of the same amount is not the withdrawal.
    $this->history = [['id' => 'p1', 'reference' => 'pay_1', 'amount' => '20', 'type' => 'debit', 'merchant' => 'Netflix', 'status' => 'success']];
    $this->artisan('cards:sync-pending')->assertSuccessful();
    expect(usdLeft($this))->toBe(100.0);

    $this->history[] = ['id' => 'w1', 'reference' => 'card_wd_77', 'amount' => '20', 'type' => 'withdraw', 'status' => 'success'];
    $this->artisan('cards:sync-pending')->assertSuccessful();
    $this->artisan('cards:sync-pending')->assertSuccessful();

    expect(usdLeft($this))->toBe(120.0)
        ->and(VirtualCardTransaction::query()->where('type', 'withdraw')->value('status'))->toBe('completed');
});

test('the card list still opens while the card partner is not answering', function () {
    aCard($this);
    $this->unreachable = ['/bitvcard/'];

    $this->actingAs($this->user, 'sanctum')->getJson('/api/v1/virtual-card/list?sync=1')->assertOk()->assertJsonCount(1, 'cards');
});

test('a withdrawal shows once in the card history, though the card partner lists it too', function () {
    $card = aCard($this);
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/withdraw/'.$card->id, ['amount' => 20, 'pin' => '482915'])->assertOk();

    $this->history = [
        ['id' => 'h1', 'reference' => 'card_wd_1', 'amount' => '20', 'type' => 'debit', 'status' => 'success'],
        ['id' => 'p1', 'reference' => 'pay_1', 'amount' => '7', 'type' => 'debit', 'merchant' => 'Spotify', 'status' => 'success'],
    ];
    $this->actingAs($this->user, 'sanctum')->getJson('/api/v1/virtual-card/list?sync=1&sync_transactions=1')->assertOk();

    expect(VirtualCardTransaction::query()->count())->toBe(2)
        ->and(VirtualCardTransaction::query()->where('provider_ref', 'card_wd_1')->count())->toBe(1)
        ->and(VirtualCardTransaction::query()->where('merchant', 'Spotify')->exists())->toBeTrue();
});

test('copies of our own withdrawals made by earlier syncs are cleared', function () {
    $card = aCard($this);
    VirtualCardTransaction::query()->create([
        'virtual_card_id' => $card->id, 'user_id' => $this->user->id, 'transaction_id' => 'tx-ours', 'provider_ref' => 'card_wd_1',
        'type' => 'withdraw', 'direction' => 'debit', 'amount' => 20, 'currency' => 'USD', 'merchant' => 'Card Withdrawal', 'status' => 'completed', 'posted_at' => now(),
    ]);
    VirtualCardTransaction::query()->create([
        'virtual_card_id' => $card->id, 'user_id' => $this->user->id, 'transaction_id' => 'h1', 'provider_ref' => 'card_wd_1',
        'type' => 'debit', 'direction' => 'debit', 'amount' => 20, 'currency' => 'USD', 'merchant' => 'Card activity', 'status' => 'success',
        'meta' => ['provider_row' => ['id' => 'h1']], 'posted_at' => now(),
    ]);

    $this->history = [['id' => 'h1', 'reference' => 'card_wd_1', 'amount' => '20', 'type' => 'debit', 'status' => 'success']];
    $this->actingAs($this->user, 'sanctum')->getJson('/api/v1/virtual-card/list?sync=1&sync_transactions=1')->assertOk();

    expect(VirtualCardTransaction::query()->pluck('transaction_id')->all())->toBe(['tx-ours']);
});

function heldForReview($test, string $type): VirtualCardTransaction
{
    config(['services.cards.fund_fee_fixed' => 0, 'services.cards.fund_fee_percent' => 0]);
    $card = aCard($test, $type === 'top_up' ? 0 : 30);
    $test->unreachable = ['/bitvcard/fund-withdraw-nfccard'];
    $path = $type === 'top_up' ? '/api/v1/virtual-card/add/fund/' : '/api/v1/virtual-card/withdraw/';
    $test->actingAs($test->user, 'sanctum')->postJson($path.$card->id, ['amount' => 20, 'pin' => '482915'])->assertStatus(202);
    $test->travel(3)->hours();
    $test->artisan('cards:sync-pending')->assertSuccessful();

    return VirtualCardTransaction::query()->where('type', $type)->firstOrFail();
}

test('a person can say a held top-up never happened, and the customer is paid back', function () {
    $row = heldForReview($this, 'top_up');
    expect($row->status)->toBe('review')->and(usdLeft($this))->toBe(80.0);

    $this->artisan('cards:review', ['action' => 'failed', 'id' => $row->id])->assertSuccessful();
    $this->artisan('cards:review', ['action' => 'failed', 'id' => $row->id])->assertFailed();

    expect($row->fresh()->status)->toBe('failed')
        ->and(usdLeft($this))->toBe(100.0);
});

test('a person can say a held top-up did happen, and the card counts it', function () {
    $row = heldForReview($this, 'top_up');

    $this->artisan('cards:review', ['action' => 'done', 'id' => $row->id, '--reference' => 'card_fund_42'])->assertSuccessful();

    expect($row->fresh()->status)->toBe('completed')
        ->and((float) VirtualCard::query()->value('balance'))->toBe(20.0)
        ->and(usdLeft($this))->toBe(80.0);
});

test('a person can settle a held withdrawal for what reached the wallet, never more than was taken', function () {
    $row = heldForReview($this, 'withdraw');

    $this->artisan('cards:review', ['action' => 'done', 'id' => $row->id, '--credited' => '25'])->assertFailed();
    $this->artisan('cards:review', ['action' => 'done', 'id' => $row->id, '--credited' => '18.40'])->assertSuccessful();
    $this->artisan('cards:review', ['action' => 'done', 'id' => $row->id, '--credited' => '18.40'])->assertFailed();

    expect($row->fresh()->status)->toBe('completed')
        ->and(usdLeft($this))->toBe(118.4);
});

test('the review list shows what waits', function () {
    heldForReview($this, 'withdraw');

    $this->artisan('cards:review')->expectsOutputToContain('needs a person')->assertSuccessful();
});

function approvedForCards($test): void
{
    answerCardQuestions($test);
    $test->kycStatus = 'approved';
    Cardholder::query()->update(['kyc_checked_at' => now()->subMinutes(10)]);
    $test->artisan('cards:sync-pending')->assertSuccessful();
}

test('a top-up ZiiroPay answers as pending is counted on the card once its history shows it done', function () {
    config(['services.cards.fund_fee_fixed' => 0, 'services.cards.fund_fee_percent' => 0]);
    $card = aCard($this, 0);

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/add/fund/'.$card->id, ['amount' => 20, 'pin' => '482915'])
        ->assertStatus(202)
        ->assertJsonPath('pending', true);
    expect((float) $card->fresh()->balance)->toBe(0.0)->and(usdLeft($this))->toBe(80.0);

    $this->history = [['id' => 'h1', 'reference' => 'card_wd_1', 'amount' => '20', 'type' => 'credit', 'status' => 'success']];
    $this->artisan('cards:sync-pending')->assertSuccessful();
    $this->artisan('cards:sync-pending')->assertSuccessful();

    expect((float) $card->fresh()->balance)->toBe(20.0)
        ->and(VirtualCardTransaction::query()->value('status'))->toBe('completed')
        ->and(usdLeft($this))->toBe(80.0);
});

test('a pending top-up its history shows failed is paid back with its fee, without any webhook', function () {
    config(['services.cards.fund_fee_fixed' => 1.90, 'services.cards.fund_fee_percent' => 2]);
    $card = aCard($this, 0);
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/add/fund/'.$card->id, ['amount' => 20, 'pin' => '482915'])->assertStatus(202);
    expect(usdLeft($this))->toBe(77.7);

    $this->history = [['id' => 'h1', 'reference' => 'card_wd_1', 'amount' => '20', 'type' => 'credit', 'status' => 'failed']];
    $this->artisan('cards:sync-pending')->assertSuccessful();
    $this->artisan('cards:sync-pending')->assertSuccessful();

    expect(usdLeft($this))->toBe(100.0)
        ->and((float) $card->fresh()->balance)->toBe(0.0)
        ->and(VirtualCardTransaction::query()->value('status'))->toBe('failed');
});

test('a top-up reported failed is not paid back while its history does not say so', function () {
    config(['services.cards.fund_fee_fixed' => 0, 'services.cards.fund_fee_percent' => 0, 'services.ziiropay.webhook_token' => 'hook-1']);
    $card = aCard($this, 0);
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/add/fund/'.$card->id, ['amount' => 20, 'pin' => '482915'])->assertStatus(202);

    $this->postJson('/api/v1/webhooks/ziiropay/hook-1', ['event' => 'virtualcard.topup.failed', 'reference' => 'card_wd_1'])->assertOk();

    expect(usdLeft($this))->toBe(80.0)
        ->and(VirtualCardTransaction::query()->value('status'))->toBe('pending');
});

test('a card still being made is announced when ZiiroPay finishes it, without any webhook', function () {
    approvedForCards($this);
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/store', ['prefund_amount' => 5])->assertSuccessful();
    $this->detailStatus = 'pending';
    VirtualCard::query()->update(['status' => 'pending']);

    $this->travel(5)->minutes();
    $this->artisan('cards:sync-pending')->assertSuccessful();
    expect(VirtualCard::query()->value('status'))->toBe('pending');

    $this->detailStatus = 'active';
    $this->artisan('cards:sync-pending')->assertSuccessful();

    expect(VirtualCard::query()->value('status'))->toBe('active')
        ->and(data_get(VirtualCard::query()->value('meta'), 'ready_notified_at'))->not->toBeNull();
});

test('a card ZiiroPay could not make is paid back in full, without any webhook', function () {
    approvedForCards($this);
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/store', ['prefund_amount' => 5])->assertSuccessful();
    VirtualCard::query()->update(['status' => 'pending']);
    expect(usdLeft($this))->toBe(85.0);

    $this->detailStatus = 'failed';
    $this->travel(5)->minutes();
    $this->artisan('cards:sync-pending')->assertSuccessful();
    $this->artisan('cards:sync-pending')->assertSuccessful();

    expect(VirtualCard::query()->value('status'))->toBe('failed')
        ->and(usdLeft($this))->toBe(100.0);
});

test('a new card not listed yet is not taken for failed, until an hour has passed', function () {
    approvedForCards($this);
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/store', ['prefund_amount' => 5])->assertSuccessful();
    VirtualCard::query()->update(['status' => 'pending']);
    $this->detailMissing = true;

    $this->travel(5)->minutes();
    $this->artisan('cards:sync-pending')->assertSuccessful();
    expect(usdLeft($this))->toBe(85.0);

    $this->travel(2)->hours();
    $this->artisan('cards:sync-pending')->assertSuccessful();
    expect(usdLeft($this))->toBe(100.0);
});

test('a card whose closing balance never came back is open again, frozen, with its money', function () {
    $card = aCard($this);

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/cancel/'.$card->id, ['pin' => '482915'])->assertOk();
    expect($card->fresh()->status)->toBe('canceled');

    $this->history = [['id' => 'h1', 'reference' => 'card_wd_1', 'amount' => '30', 'type' => 'debit', 'status' => 'failed']];
    $this->artisan('cards:sync-pending')->assertSuccessful();

    expect($card->fresh()->status)->toBe('frozen')
        ->and((float) $card->fresh()->balance)->toBe(30.0)
        ->and(usdLeft($this))->toBe(100.0);
});

test('a card ZiiroPay closed itself pays what was on it to the customer, once', function () {
    config(['services.ziiropay.webhook_token' => 'hook-1']);
    $card = aCard($this);
    $this->detailStatus = 'terminated';

    $this->postJson('/api/v1/webhooks/ziiropay/hook-1', ['event' => 'virtualcard.terminated', 'cardId' => 'nfc-1'])->assertOk();
    $this->postJson('/api/v1/webhooks/ziiropay/hook-1', ['event' => 'virtualcard.terminated', 'cardId' => 'nfc-1'])->assertOk();

    expect($card->fresh()->status)->toBe('canceled')
        ->and(usdLeft($this))->toBe(130.0);
});

test('a "closed" notice for a card ZiiroPay still shows working changes nothing', function () {
    config(['services.ziiropay.webhook_token' => 'hook-1']);
    $card = aCard($this);

    $this->postJson('/api/v1/webhooks/ziiropay/hook-1', ['event' => 'virtualcard.terminated', 'cardId' => 'nfc-1'])->assertOk();

    expect($card->fresh()->status)->toBe('active')
        ->and(usdLeft($this))->toBe(100.0);
});

test('a withdrawal webhook can never pay more than was taken off the card', function () {
    config(['services.ziiropay.webhook_token' => 'hook-1']);
    $card = aCard($this);
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/withdraw/'.$card->id, ['amount' => 20, 'pin' => '482915'])->assertOk();

    $this->history = [['id' => 'h1', 'reference' => 'card_wd_1', 'amount' => '20', 'type' => 'debit', 'status' => 'success']];
    $this->postJson('/api/v1/webhooks/ziiropay/hook-1', ['event' => 'virtualcard.withdrawal.success', 'cardId' => 'nfc-1', 'reference' => 'card_wd_1', 'credited' => '5000'])->assertOk();

    expect(usdLeft($this))->toBe(120.0);
});

test('closing a card takes the PIN', function () {
    $card = aCard($this);

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/cancel/'.$card->id)->assertStatus(422);
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/cancel/'.$card->id, ['pin' => '111111'])->assertStatus(422);

    expect($card->fresh()->status)->toBe('active');
});

test('a second card order sent while one is going through is turned away', function () {
    approvedForCards($this);
    Illuminate\Support\Facades\Cache::lock('card-order:'.$this->user->id, 120)->get();

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/store', ['prefund_amount' => 5])
        ->assertStatus(409)
        ->assertJsonPath('reason_code', 'CARD_ORDER_IN_PROGRESS');

    expect(usdLeft($this))->toBe(100.0);
});

test('a reloadable card is printed in the verified name, whatever name the app sends', function () {
    approvedForCards($this);

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/store', ['prefund_amount' => 5, 'holder_name' => 'SOMEONE ELSE'])->assertSuccessful();

    expect($this->cardOrdered['name'])->toBe('MOPARA PAIR AYAT')
        ->and(VirtualCard::query()->value('holder_name'))->toBe('MOPARA PAIR AYAT');
});

test('money already on its way off a card cannot be withdrawn again', function () {
    $card = aCard($this);
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/withdraw/'.$card->id, ['amount' => 20, 'pin' => '482915'])->assertOk();

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/withdraw/'.$card->id, ['amount' => 20, 'pin' => '482915'])
        ->assertStatus(422)
        ->assertJsonPath('errors.amount.0', fn ($message) => str_contains((string) $message, 'already on its way'));
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/withdraw/'.$card->id, ['amount' => 10, 'pin' => '482915'])->assertOk();
});

test('the customer sees the card partner\'s reason, without our plumbing', function () {
    config(['services.cards.one_time.enabled' => true]);
    $this->oneTimePaused = true;

    orderOneTimeCard($this)->assertStatus(422)
        ->assertJsonPath('errors.card.0', 'Card creation is temporarily unavailable. Please use a reloadable card for now.');
});

test('our account running low at the card partner is never told to the customer as theirs', function () {
    approvedForCards($this);
    $this->createRefusal = 'Insufficient balance';

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/store', ['prefund_amount' => 5])
        ->assertStatus(422)
        ->assertJsonPath('errors.card.0', 'Card services are busy right now. Please try again in a little while.');

    expect(usdLeft($this))->toBe(100.0);
});

test('the card check passes when ZiiroPay holds enough and nothing waits', function () {
    $this->artisan('cards:reconcile')->expectsOutputToContain('Cards add up.')->assertSuccessful();
});

test('the card check speaks up when ZiiroPay runs low', function () {
    $this->accountBalance = '40.00';

    $this->artisan('cards:reconcile')->expectsOutputToContain('top it up')->assertFailed();
});

test('the card check points at what waits for a person', function () {
    heldForReview($this, 'withdraw');

    $this->artisan('cards:reconcile')->expectsOutputToContain('cards:review')->assertFailed();
});

function cardWithCap($test, bool $freezeOnCap): VirtualCard
{
    $card = aCard($test);
    $test->actingAs($test->user, 'sanctum')->postJson('/api/v1/virtual-card/settings/'.$card->id, ['daily_limit' => 10, 'freeze_on_cap' => $freezeOnCap])
        ->assertOk()
        ->assertJsonPath('settings.freeze_on_cap', $freezeOnCap);
    // The card's history was read before: what comes now is new.
    $card->update(['meta' => array_merge((array) $card->fresh()->meta, ['provider_transactions_sync_at' => now()->subHour()->toIso8601String()])]);
    $test->history = [['id' => 'p1', 'reference' => 'pay_1', 'amount' => '15', 'type' => 'debit', 'merchant' => 'Steam', 'status' => 'success', 'created_at' => now()->toIso8601String()]];
    $test->actingAs($test->user, 'sanctum')->getJson('/api/v1/virtual-card/list?sync=1&sync_transactions=1')->assertOk();

    return $card->fresh();
}

test('passing a cap freezes the card at the card partner, when the customer asked for that', function () {
    $card = cardWithCap($this, true);

    expect($card->status)->toBe('frozen')
        ->and((bool) data_get($card->controls, 'freeze_card'))->toBeTrue();
    Http::assertSent(fn ($request) => str_contains($request->url(), '/bitvcard/nfc-cards/status'));
});

test('passing a cap only warns, when the customer did not ask for a freeze', function () {
    $card = cardWithCap($this, false);

    expect($card->status)->toBe('active');
    Http::assertNotSent(fn ($request) => str_contains($request->url(), '/bitvcard/nfc-cards/status'));
});

test('the card list asks the card partner once, not once per card, when it is not answering', function () {
    foreach (range(1, 3) as $n) {
        VirtualCard::query()->create([
            'user_id' => $this->user->id, 'name' => "Card {$n}", 'holder_name' => 'X', 'provider' => 'ziiropay',
            'provider_card_id' => "nfc-{$n}", 'status' => 'active', 'currency' => 'USD', 'balance' => 5,
        ]);
    }
    $this->unreachable = ['/bitvcard/'];

    $this->actingAs($this->user, 'sanctum')->getJson('/api/v1/virtual-card/list?sync=1')->assertOk()->assertJsonCount(3, 'cards');

    expect(count(array_filter($this->asked, fn ($url) => str_contains($url, '/bitvcard/'))))->toBe(1);
});

/** The parameters of every call made to ZiiroPay's card API. */
function ziiroCardCalls(): array
{
    return Http::recorded()
        ->filter(fn ($pair) => str_contains($pair[0]->url(), '/bitvcard/'))
        ->map(fn ($pair) => $pair[0]->data())
        ->values()
        ->all();
}

test('live, no call to ZiiroPay carries a mode, which it turns away as invalid', function () {
    approvedForCards($this);
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/store', ['prefund_amount' => 5])->assertSuccessful();
    $card = VirtualCard::query()->firstOrFail();
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/cancel/'.$card->id, ['pin' => '482915']);

    $calls = ziiroCardCalls();
    expect($calls)->not->toBeEmpty();
    foreach ($calls as $params) {
        expect($params)->not->toHaveKey('mode')->and($params['public_key'] ?? null)->toBe('ziiro_test');
    }
});

test('in sandbox, every call to ZiiroPay says so', function () {
    config(['services.ziiropay.mode' => 'sandbox']);
    $card = aCard($this);
    $this->actingAs($this->user, 'sanctum')->getJson('/api/v1/virtual-card/list?sync=1')->assertOk();
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/cancel/'.$card->id, ['pin' => '482915']);

    $calls = ziiroCardCalls();
    expect($calls)->not->toBeEmpty();
    foreach ($calls as $params) {
        expect($params['mode'] ?? null)->toBe('sandbox');
    }
});

test('a card is recorded as ZiiroPay\'s', function () {
    approvedForCards($this);

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/store', ['prefund_amount' => 5])->assertSuccessful();

    expect(VirtualCard::query()->value('provider'))->toBe('ziiropay');
});

test('a profile missing its address stops the card order before anything is charged', function () {
    $this->user->forceFill(['address' => null, 'city' => null, 'zip' => null])->save();
    answerCardQuestions($this);

    expect($this->kycSent)->toBeNull();

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/store', ['prefund_amount' => 5])
        ->assertStatus(422)
        ->assertJsonFragment(['Add your address, city, postcode to your profile, then order the card again.']);

    expect(usdLeft($this))->toBe(100.0)
        ->and($this->cardOrdered)->toBeNull();
});

test('the ZiiroPay webhook takes only its own token, with or without the /api/v1 prefix', function () {
    config(['services.ziiropay.webhook_token' => 'ziiro-hook']);

    $this->postJson('/api/v1/webhooks/ziiropay/ziiro-hook', ['event' => 'ping'])->assertOk();
    $this->postJson('/webhooks/ziiropay/ziiro-hook', ['event' => 'ping'])->assertOk();
    $this->postJson('/api/v1/webhooks/ziiropay/wrong', ['event' => 'ping'])->assertNotFound();
});

test('on a real server, a card webhook with no token configured is turned away', function () {
    config(['services.ziiropay.webhook_token' => null]);
    app()['env'] = 'production';

    $this->postJson('/api/v1/webhooks/ziiropay', ['event' => 'virtualcard.created.complete', 'cardId' => 'nfc-1'])->assertStatus(503);

    app()['env'] = 'testing';
});

test('a live card still being made is not shown as ready', function () {
    $this->newCardStatus = 'pending';
    $this->detailStatus = 'pending';
    approvedForCards($this);

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/virtual-card/store', ['prefund_amount' => 5])->assertSuccessful();

    expect(VirtualCard::query()->value('status'))->not->toBe('active');
});
