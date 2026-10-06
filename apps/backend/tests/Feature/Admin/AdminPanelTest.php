<?php

use App\Models\Admin;
use App\Models\UsdtDeposit;
use App\Models\UsdtDepositAddress;
use App\Models\User;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

/*
 * The admin panel: team accounts of their own, each role seeing only its part, and every change
 * made through the app's own services and written down.
 */

function teamMember(string $role = Admin::OWNER, bool $withAuthenticator = true): Admin
{
    $admin = Admin::query()->create([
        'name' => ucfirst($role), 'email' => $role.'@nyzen.test', 'password' => 'a-long-password-123', 'role' => $role, 'is_active' => true,
    ]);
    if ($withAuthenticator) {
        $admin->saveAppAuthenticationSecret('JBSWY3DPEHPK3PXP');
    }

    return $admin;
}

function heldDeposit(): UsdtDeposit
{
    $user = User::factory()->create();
    $address = UsdtDepositAddress::query()->create([
        'user_id' => $user->id, 'network' => 'TRC20', 'provider' => 'ziiropay', 'address' => 'TXDUzr1QwaaNjL5rnhVEKHHrecpwyfifLF', 'mode' => 'live',
        'webhook_token_hash' => hash('sha256', 'x'),
    ]);

    return UsdtDeposit::query()->create([
        'user_id' => $user->id, 'usdt_deposit_address_id' => $address->id, 'tx_hash' => 'offChain-abc', 'amount' => 25,
        'status' => UsdtDeposit::HELD, 'hold_reason' => 'Off-chain transfer',
    ]);
}

test('a customer account cannot open the admin panel', function () {
    $this->actingAs(User::factory()->create())->get('/admin')->assertRedirect('/admin/login');
});

test('the owner sees the USDT queue', function () {
    heldDeposit();

    $this->actingAs(teamMember(), 'admin')->get('/admin/usdt-deposits')->assertOk()->assertSee('offChain-abc');
});

test('support cannot open the money queues', function () {
    $this->actingAs(teamMember(Admin::SUPPORT), 'admin')->get('/admin/usdt-deposits')->assertForbidden();
});

test('a team member without an authenticator app is sent to set one up', function () {
    $this->actingAs(teamMember(Admin::OWNER, withAuthenticator: false), 'admin')->get('/admin/usdt-deposits')
        ->assertRedirect();
});

test('approving a held USDT deposit credits the customer and is written down', function () {
    config(['services.strowallet.usdt.fee_percent' => 0, 'services.strowallet.usdt.fee_fixed' => 0]);
    $deposit = heldDeposit();
    $admin = teamMember(Admin::OPERATIONS);

    Livewire\Livewire::actingAs($admin, 'admin')
        ->test(App\Filament\Resources\UsdtDeposits\Pages\ListUsdtDeposits::class)
        ->callAction(Filament\Actions\Testing\TestAction::make('approve')->table($deposit));

    $wallets = app(WalletFlowService::class);
    expect($deposit->fresh()->status)->toBe('credited')
        ->and($wallets->displayBalance($wallets->walletFor($deposit->user, 'USDT'), 'USDT'))->toBe(25.0)
        ->and(App\Models\AdminAuditLog::query()->where('action', 'usdt.approve')->where('admin_id', $admin->id)->exists())->toBeTrue();
});

test('every screen opens for the owner', function () {
    $customer = User::factory()->create();
    $ticket = App\Models\SupportTicket::query()->create(['user_id' => $customer->id, 'ticket' => 'T-1001', 'subject' => 'Card question', 'priority' => 'MEDIUM', 'status' => 'OPEN', 'last_reply_at' => now()]);
    $owner = teamMember();

    foreach (['/admin', '/admin/usdt-deposits', '/admin/card-checks', '/admin/mfs-transfers', '/admin/payouts', '/admin/customers',
        '/admin/customers/'.$customer->id, '/admin/tickets', '/admin/tickets/'.$ticket->id, '/admin/team', '/admin/team/create', '/admin/audit-log'] as $path) {
        $this->actingAs($owner, 'admin')->get($path)->assertOk();
    }
});

test('each role sees only its part', function () {
    $support = teamMember(Admin::SUPPORT);
    $this->actingAs($support, 'admin')->get('/admin/tickets')->assertOk();
    $this->actingAs($support, 'admin')->get('/admin/customers')->assertOk();
    foreach (['/admin/payouts', '/admin/mfs-transfers', '/admin/card-checks', '/admin/team', '/admin/audit-log'] as $path) {
        $this->actingAs($support, 'admin')->get($path)->assertForbidden();
    }

    // A new person signing in starts a new session.
    $this->flushSession();
    $operations = teamMember(Admin::OPERATIONS);
    $this->actingAs($operations, 'admin')->get('/admin/payouts')->assertOk();
    $this->actingAs($operations, 'admin')->get('/admin/team')->assertForbidden();
    $this->actingAs($operations, 'admin')->get('/admin/audit-log')->assertForbidden();

    $this->flushSession();
    $compliance = teamMember(Admin::COMPLIANCE);
    $this->actingAs($compliance, 'admin')->get('/admin/audit-log')->assertOk();
    $this->actingAs($compliance, 'admin')->get('/admin/usdt-deposits')->assertForbidden();
});

test('a turned-off team member cannot get in', function () {
    $admin = teamMember(Admin::OPERATIONS);
    $admin->update(['is_active' => false]);

    $this->actingAs($admin, 'admin')->get('/admin/payouts')->assertForbidden();
});

test('support can reply to a ticket and close it, compliance cannot', function () {
    $customer = User::factory()->create();
    $ticket = App\Models\SupportTicket::query()->create(['user_id' => $customer->id, 'ticket' => 'T-3003', 'subject' => 'Hello', 'priority' => 'LOW', 'status' => 'OPEN', 'last_reply_at' => now()]);

    Livewire\Livewire::actingAs(teamMember(Admin::SUPPORT), 'admin')
        ->test(App\Filament\Resources\SupportTickets\Pages\ViewSupportTicket::class, ['record' => $ticket->id])
        ->callAction('reply', ['message' => 'Hi, how can we help?'])
        ->callAction('close');

    expect($ticket->fresh()->status)->toBe('CLOSED')
        ->and(App\Models\SupportTicketReply::query()->where('sender_type', 'SUPPORT')->count())->toBe(1)
        ->and(App\Models\AdminAuditLog::query()->whereIn('action', ['ticket.reply', 'ticket.close'])->count())->toBe(2);

    Livewire\Livewire::actingAs(teamMember(Admin::COMPLIANCE), 'admin')
        ->test(App\Filament\Resources\SupportTickets\Pages\ViewSupportTicket::class, ['record' => $ticket->id])
        ->assertActionHidden('reply');
});

test('operations suspends a customer, who is signed out everywhere', function () {
    $customer = User::factory()->create(['account_status' => 'active']);
    $customer->createToken('phone');

    Livewire\Livewire::actingAs(teamMember(Admin::OPERATIONS), 'admin')
        ->test(App\Filament\Resources\Customers\Pages\ViewCustomer::class, ['record' => $customer->id])
        ->callAction('suspend', ['reason' => 'Reported stolen phone']);

    expect($customer->fresh()->account_status)->toBe('suspended')
        ->and($customer->tokens()->count())->toBe(0)
        ->and(App\Models\AdminAuditLog::query()->where('action', 'customer.suspend')->exists())->toBeTrue();
});

test('support can look at a customer but not suspend them, and looking is written down', function () {
    $customer = User::factory()->create(['account_status' => 'active']);

    Livewire\Livewire::actingAs(teamMember(Admin::SUPPORT), 'admin')
        ->test(App\Filament\Resources\Customers\Pages\ViewCustomer::class, ['record' => $customer->id])
        ->assertActionHidden('suspend')
        ->assertActionHidden('clearPinLock');

    expect(App\Models\AdminAuditLog::query()->where('action', 'customer.view')->where('subject_id', $customer->id)->exists())->toBeTrue();
});

test('customer view page renders full profile with wallets, cards, transactions, and compliance metrics', function () {
    $customer = User::factory()->create([
        'name' => 'Ayat Test',
        'username' => 'ayattest',
        'email' => 'ayat@test.com',
        'phone' => '+8801700000000',
        'wallet_id' => 'WALLET123',
        'account_status' => 'active',
        'address' => 'House 1',
        'city' => 'Dhaka',
    ]);
    App\Models\Wallet::query()->create(['user_id' => $customer->id, 'currency' => 'BDT', 'balance' => 500, 'status' => 'active']);
    App\Models\Wallet::query()->create(['user_id' => $customer->id, 'currency' => 'USD', 'balance' => 20, 'status' => 'active']);
    App\Models\VirtualCard::query()->create([
        'user_id' => $customer->id,
        'name' => 'Everyday Card',
        'holder_name' => 'Ayat Test',
        'provider' => 'strowallet',
        'provider_card_id' => 'card-1',
        'status' => 'active',
        'currency' => 'USD',
        'balance' => 10,
        'last4' => '4321',
        'kind' => 'reloadable',
    ]);
    App\Models\KycSubmission::query()->create([
        'user_id' => $customer->id,
        'status' => 'approved',
        'provider' => 'didit',
        'tier' => 1,
        'risk_level' => 'low',
        'risk_score' => 5,
        'document_type' => 'national_id',
        'reviewed_at' => now(),
    ]);
    App\Models\SupportTicket::query()->create([
        'user_id' => $customer->id,
        'ticket' => 'TKT-9999',
        'subject' => 'Need help with transfer',
        'priority' => 'high',
        'status' => 'open',
    ]);
    App\Models\UserBankAccount::query()->create([
        'user_id' => $customer->id,
        'bank_name' => 'Eastern Bank Ltd',
        'account_name' => 'Ayat Test',
        'account_number' => '123456789876',
        'account_number_last4' => '9876',
        'currency' => 'BDT',
        'status' => 'active',
        'is_default' => true,
    ]);
    App\Models\AdminAuditLog::query()->create([
        'action' => 'customer.internal_note',
        'subject_type' => User::class,
        'subject_id' => $customer->id,
        'summary' => 'Admin Note: VIP Customer verification done',
        'details' => ['note' => 'VIP Customer verification done', 'importance' => 'normal'],
    ]);

    Livewire\Livewire::actingAs(teamMember(Admin::OPERATIONS), 'admin')
        ->test(App\Filament\Resources\Customers\Pages\ViewCustomer::class, ['record' => $customer->id])
        ->assertSuccessful()
        ->assertSee('Ayat Test')
        ->assertSee('ayattest')
        ->assertSee('WALLET123')
        ->assertSee('BDT')
        ->assertSee('USD')
        ->assertSee('Everyday Card')
        ->assertSee('TKT-9999')
        ->assertSee('Eastern Bank Ltd')
        ->assertSee('VIP Customer verification done');
});

test('operations can edit customer profile, reset pin, force logout, and override kyc', function () {
    $customer = User::factory()->create([
        'name' => 'Old Name',
        'username' => 'olduser',
        'email' => 'old@example.com',
        'phone' => '+8801711111111',
        'transaction_pin' => 'hashed_pin_123',
    ]);
    $customer->createToken('phone');

    $page = Livewire\Livewire::actingAs(teamMember(Admin::OPERATIONS), 'admin')
        ->test(App\Filament\Resources\Customers\Pages\ViewCustomer::class, ['record' => $customer->id]);

    // 1. Edit Profile
    $page->callAction('editProfile', [
        'name' => 'New Name',
        'username' => 'newuser',
        'email' => 'new@example.com',
        'phone' => '+8801722222222',
        'country_code' => 'BD',
        'city' => 'Chittagong',
    ])->assertHasNoActionErrors();

    expect($customer->fresh()->name)->toBe('New Name')
        ->and($customer->fresh()->email)->toBe('new@example.com')
        ->and($customer->fresh()->city)->toBe('Chittagong');

    // 2. Reset PIN
    $page->callAction('resetPin')->assertHasNoActionErrors();
    expect($customer->fresh()->transaction_pin)->toBeNull();

    // 3. Force Sign-out
    $page->callAction('forceSignOut')->assertHasNoActionErrors();
    expect($customer->fresh()->tokens()->count())->toBe(0);

    // 4. Override KYC
    $page->callAction('overrideKyc', [
        'status' => 'approved',
        'tier' => 2,
        'reason' => 'Physical document verified manually by operations',
    ])->assertHasNoActionErrors();

    $kyc = App\Models\KycSubmission::query()->where('user_id', $customer->id)->latest('id')->first();
    expect($kyc)->not->toBeNull()
        ->and($kyc->status)->toBe('approved')
        ->and((int) $kyc->tier)->toBe(2);
});

test('operations can send direct notification and save internal admin notes with audit trail', function () {
    $customer = User::factory()->create([
        'name' => 'Notification Target',
        'email' => 'target@example.com',
    ]);

    $page = Livewire\Livewire::actingAs(teamMember(Admin::OPERATIONS), 'admin')
        ->test(App\Filament\Resources\Customers\Pages\ViewCustomer::class, ['record' => $customer->id]);

    // 1. Add Internal Note
    $page->callAction('addNote', [
        'importance' => 'important',
        'note' => 'Customer called support regarding KYC passport submission.',
    ])->assertHasNoActionErrors();

    $noteLog = App\Models\AdminAuditLog::query()
        ->where('action', 'customer.internal_note')
        ->where('subject_id', $customer->id)
        ->first();

    expect($noteLog)->not->toBeNull()
        ->and($noteLog->details['importance'])->toBe('important')
        ->and($noteLog->details['note'])->toContain('Customer called support');

    // 2. Send Direct Notification
    $page->callAction('sendNotification', [
        'title' => 'Account Alert',
        'message' => 'Your documents are being verified by our compliance team.',
        'type' => 'kyc',
        'channels' => ['in_app'],
    ])->assertHasNoActionErrors();

    $notifLog = App\Models\AdminAuditLog::query()
        ->where('action', 'customer.direct_notification')
        ->where('subject_id', $customer->id)
        ->first();

    expect($notifLog)->not->toBeNull()
        ->and($notifLog->details['title'])->toBe('Account Alert')
        ->and(App\Models\UserNotification::query()->where('user_id', $customer->id)->where('title', 'Account Alert')->exists())->toBeTrue();
});

test('a mobile wallet transfer is marked arrived only with the wallet\'s transaction ID', function () {
    $transfer = Mockery::mock(App\Services\MfsLifecycleService::class);
    $transfer->shouldReceive('manuallySetStatus')->once()
        ->withArgs(fn ($record, $status, $note, $by, $ref) => $status === 'completed' && $ref === 'BK123456')
        ->andReturnUsing(fn () => (new App\Models\Transaction)->forceFill(['status' => 'completed', 'tx_ref' => 'TX-MFS-1']));
    app()->instance(App\Services\MfsLifecycleService::class, $transfer);
    $sender = User::factory()->create();
    $row = App\Models\MfsTransfer::query()->forceCreate([
        'user_id' => $sender->id, 'reference' => 'MFS-1', 'status' => 'pending', 'provider' => 'bkash', 'recipient_name' => 'Rahim',
        'source_currency' => 'USD', 'source_amount' => 10, 'source_fee' => 0, 'source_total_debit' => 10, 'payout_currency' => 'BDT', 'payout_amount' => 1200,
    ]);

    $operations = teamMember(Admin::OPERATIONS);
    Livewire\Livewire::actingAs($operations, 'admin')
        ->test(App\Filament\Resources\MfsTransfers\Pages\ListMfsTransfers::class)
        ->callAction(Filament\Actions\Testing\TestAction::make('complete')->table($row), ['provider_ref' => ''])
        ->assertHasFormErrors(['provider_ref' => 'required']);
    Livewire\Livewire::actingAs($operations, 'admin')
        ->test(App\Filament\Resources\MfsTransfers\Pages\ListMfsTransfers::class)
        ->callAction(Filament\Actions\Testing\TestAction::make('complete')->table($row), ['provider_ref' => 'BK123456']);

    expect(App\Models\AdminAuditLog::query()->where('action', 'mfs.completed')->exists())->toBeTrue();
});

test('only the owner adds team members, and the last owner stays an owner', function () {
    $owner = teamMember();

    Livewire\Livewire::actingAs($owner, 'admin')
        ->test(App\Filament\Resources\Admins\Pages\CreateAdmin::class)
        ->fillForm(['name' => 'Rina', 'email' => 'rina@nyzen.test', 'role' => Admin::SUPPORT, 'is_active' => true, 'password' => 'a-very-long-password'])
        ->call('create')
        ->assertHasNoFormErrors();
    expect(Admin::query()->where('email', 'rina@nyzen.test')->value('role'))->toBe(Admin::SUPPORT);

    Livewire\Livewire::actingAs($owner, 'admin')
        ->test(App\Filament\Resources\Admins\Pages\EditAdmin::class, ['record' => $owner->id])
        ->fillForm(['role' => Admin::SUPPORT])
        ->call('save');
    expect($owner->fresh()->role)->toBe(Admin::OWNER);
});

test('admin:create adds a team member from the server, with a one-time password', function () {
    $this->artisan('admin:create', ['email' => 'boss@nyzen.test', '--role' => 'owner', '--name' => 'Boss'])
        ->expectsOutputToContain('One-time password')
        ->assertSuccessful();

    expect(Admin::query()->where('email', 'boss@nyzen.test')->value('role'))->toBe('owner');
});

test('signing in is written down', function () {
    $admin = teamMember(Admin::SUPPORT);

    Illuminate\Support\Facades\Auth::guard('admin')->login($admin);

    expect(App\Models\AdminAuditLog::query()->where('action', 'admin.login')->where('admin_id', $admin->id)->exists())->toBeTrue()
        ->and($admin->fresh()->last_login_at)->not->toBeNull();
});

test('the owner sets a service live, hides another, and the app sees it at once', function () {
    $owner = teamMember();
    App\Models\HomeScreenSetting::current();

    $page = Livewire\Livewire::actingAs($owner, 'admin')->test(App\Filament\Pages\AppControls::class);
    $services = collect($page->get('data.services'))->map(function (array $row): array {
        $row['state'] = match ($row['screen']) {
            'LoanScreen' => 'soon',
            'DonationScreen' => 'hidden',
            'MfsScreen' => 'new',
            default => $row['state'],
        };

        return $row;
    })->all();
    $page->set('data.services', $services)->set('data.airtime_enabled', false)->call('save')->assertHasNoErrors();

    $customer = User::factory()->create();
    $home = $this->actingAs($customer, 'sanctum')->getJson('/api/v1/dashboard')->assertOk()->json('home.services');
    $byScreen = collect($home)->keyBy('screen');

    expect($byScreen->has('DonationScreen'))->toBeFalse()
        ->and($byScreen['LoanScreen']['state'])->toBe('soon')
        ->and($byScreen['MfsScreen']['state'])->toBe('new')
        ->and($byScreen['BillPayScreen']['state'])->toBe('live')
        ->and((bool) App\Models\AppModuleSetting::current()->airtime_enabled)->toBeFalse()
        ->and(App\Models\AdminAuditLog::query()->where('action', 'app.controls')->exists())->toBeTrue();
});

test('only the owner changes what the app offers', function () {
    $this->actingAs(teamMember(Admin::OPERATIONS), 'admin')->get('/admin/app-controls')->assertForbidden();
    $this->flushSession();
    $this->actingAs(teamMember(), 'admin')->get('/admin/app-controls')->assertOk();
});

test('the owner changes a card fee, the app shows it, and it survives a restart', function () {
    $owner = teamMember();

    Livewire\Livewire::actingAs($owner, 'admin')
        ->test(App\Filament\Pages\FeesAndLimits::class)
        ->set('data.services__strowallet__card_issue_fee', 8)
        ->set('data.services__strowallet__usdt__min_deposit', 10)
        ->call('save');

    $this->actingAs(User::factory()->create(), 'sanctum')->getJson('/api/v1/virtual-card/list')
        ->assertJsonPath('issue_fee', 8);

    // A fresh start reads the .env value first, then the saved one takes its place.
    App\Support\AdjustableSettings::forget();
    config(['services.strowallet.card_issue_fee' => 6, 'services.strowallet.usdt.min_deposit' => 5]);
    App\Support\AdjustableSettings::apply();
    expect((float) config('services.strowallet.card_issue_fee'))->toBe(8.0)
        ->and((float) config('services.strowallet.usdt.min_deposit'))->toBe(10.0);

    $log = App\Models\AdminAuditLog::query()->where('action', 'app.fees')->firstOrFail();
    expect($log->details['services.strowallet.card_issue_fee'])->toMatchArray(['to' => 8]);
});

test('a fee outside its safe range saves nothing', function () {
    Livewire\Livewire::actingAs(teamMember(), 'admin')
        ->test(App\Filament\Pages\FeesAndLimits::class)
        ->set('data.services__strowallet__card_fund_fee_percent', 50)
        ->set('data.services__strowallet__card_issue_fee', 9)
        ->call('save');

    expect(Illuminate\Support\Facades\DB::table('admin_settings')->count())->toBe(0);
});

test('only the owner changes fees', function () {
    $this->actingAs(teamMember(Admin::OPERATIONS), 'admin')->get('/admin/fees-and-limits')->assertForbidden();
    $this->flushSession();
    $this->actingAs(teamMember(), 'admin')->get('/admin/fees-and-limits')->assertOk();
});

test('support writes an FAQ and the app shows it', function () {
    Livewire\Livewire::actingAs(teamMember(Admin::SUPPORT), 'admin')
        ->test(App\Filament\Resources\Faqs\Pages\CreateFaq::class)
        ->fillForm(['question' => 'How long does a USDT deposit take?', 'answer' => 'A few minutes after TRON confirms it.', 'sort_order' => 1, 'is_active' => true])
        ->call('create')
        ->assertHasNoFormErrors();

    expect(App\Models\AppFaq::query()->where('question', 'like', 'How long%')->exists())->toBeTrue()
        ->and(App\Models\AdminAuditLog::query()->where('action', 'faq.add')->exists())->toBeTrue();
});

test('a policy is never removed, only changed or hidden', function () {
    $policy = App\Models\AppPolicy::query()->create(['key' => 'terms', 'title' => 'Terms', 'content' => 'v1', 'is_active' => true, 'sort_order' => 0]);

    expect(App\Filament\Resources\Policies\PolicyResource::canDelete($policy))->toBeFalse();
});

test('coupons are the owner\'s: support cannot open them', function () {
    $this->actingAs(teamMember(Admin::SUPPORT), 'admin')->get('/admin/coupons')->assertForbidden();
    $this->flushSession();
    $this->actingAs(teamMember(), 'admin')->get('/admin/coupons')->assertOk();
});

test('the owner adds a coupon with its code in capitals, and a percent above 90 is refused', function () {
    $owner = teamMember();

    Livewire\Livewire::actingAs($owner, 'admin')
        ->test(App\Filament\Resources\Coupons\Pages\CreateCoupon::class)
        ->fillForm(['title' => 'Too good', 'coupon_code' => 'huge', 'discount_type' => 'percent', 'discount_value' => 95, 'is_active' => true])
        ->call('create')
        ->assertHasFormErrors(['discount_value']);

    Livewire\Livewire::actingAs($owner, 'admin')
        ->test(App\Filament\Resources\Coupons\Pages\CreateCoupon::class)
        ->fillForm(['title' => 'Launch week', 'coupon_code' => 'launch10', 'discount_type' => 'percent', 'discount_value' => 10, 'is_active' => true])
        ->call('create')
        ->assertHasNoFormErrors();

    expect(App\Models\BenefitCoupon::query()->where('coupon_code', 'LAUNCH10')->exists())->toBeTrue();
});

test('the owner adds a country, and stopping it takes it out of the app', function () {
    $owner = teamMember();

    Livewire\Livewire::actingAs($owner, 'admin')
        ->test(App\Filament\Resources\Countries\Pages\CreateCountry::class)
        ->fillForm(['code' => 'bd', 'name' => 'Bangladesh', 'dial_code' => '+880', 'mobile_number_digit' => 10, 'sort_order' => 1, 'is_active' => true])
        ->call('create')
        ->assertHasNoFormErrors();

    $country = App\Models\Country::query()->where('code', 'BD')->firstOrFail();
    $customer = User::factory()->create();

    $this->actingAs($customer, 'sanctum')->getJson('/api/v1/countries')
        ->assertOk()
        ->assertJsonPath('countries.0.dial_code', '+880')
        ->assertJsonPath('countries.0.mobile_number_digit', 10);

    Livewire\Livewire::actingAs($owner, 'admin')
        ->test(App\Filament\Resources\Countries\Pages\ListCountries::class)
        ->callAction(Filament\Actions\Testing\TestAction::make('toggleOffered')->table($country));

    expect($country->fresh()->is_active)->toBeFalse()
        ->and(App\Models\AdminAuditLog::query()->where('action', 'country.withdraw')->exists())->toBeTrue();

    $this->actingAs($customer, 'sanctum')->getJson('/api/v1/countries')
        ->assertOk()
        ->assertJsonPath('countries', []);
});

test('a country is never removed, only stopped', function () {
    $country = App\Models\Country::query()->create(['name' => 'Bangladesh', 'code' => 'BD', 'dial_code' => '+880', 'is_active' => true]);

    expect(App\Filament\Resources\Countries\CountryResource::canDelete($country))->toBeFalse();
});

test('transactions and cards open for anyone who sees customers', function () {
    $customer = User::factory()->create();
    app(WalletFlowService::class)->record($customer, app(WalletFlowService::class)->walletFor($customer, 'USD'), 'add_money', 'credit', 25, 0, 25);

    $support = teamMember(Admin::SUPPORT);
    $this->actingAs($support, 'admin')->get('/admin/transactions')->assertOk()->assertSee('add_money');
    $this->actingAs($support, 'admin')->get('/admin/cards')->assertOk();
});

test('operations downloads transactions as CSV, safe for spreadsheets, and the download is written down', function () {
    $customer = User::factory()->create(['name' => '=HYPERLINK("http://evil")']);
    app(WalletFlowService::class)->record($customer, app(WalletFlowService::class)->walletFor($customer, 'USD'), 'add_money', 'credit', 25, 0, 25);

    $page = Livewire\Livewire::actingAs(teamMember(Admin::OPERATIONS), 'admin')
        ->test(App\Filament\Resources\Transactions\Pages\ListTransactions::class);
    $response = $page->instance()->exportCsv();
    ob_start();
    $response->sendContent();
    $csv = (string) ob_get_clean();

    expect($csv)->toContain('add_money')
        ->and($csv)->toContain("'=HYPERLINK")
        ->and(App\Models\AdminAuditLog::query()->where('action', 'transactions.export')->exists())->toBeTrue();
});

test('support cannot download transactions', function () {
    Livewire\Livewire::actingAs(teamMember(Admin::SUPPORT), 'admin')
        ->test(App\Filament\Resources\Transactions\Pages\ListTransactions::class)
        ->assertActionHidden('export');
});

test('operations freezes a card at the card partner, with a reason, and it is written down', function () {
    $service = Mockery::mock(App\Services\StrowalletVirtualCardService::class);
    $service->shouldReceive('setFreezeStatus')->once()->with('nfc-9', true)->andReturn(['success' => true]);
    app()->instance(App\Services\StrowalletVirtualCardService::class, $service);
    $customer = User::factory()->create();
    $card = App\Models\VirtualCard::query()->create([
        'user_id' => $customer->id, 'name' => 'Everyday', 'holder_name' => 'X', 'provider' => 'strowallet', 'provider_card_id' => 'nfc-9',
        'status' => 'active', 'currency' => 'USD', 'balance' => 10, 'last4' => '1234',
    ]);

    Livewire\Livewire::actingAs(teamMember(Admin::OPERATIONS), 'admin')
        ->test(App\Filament\Resources\Cards\Pages\ListCards::class)
        ->callAction(Filament\Actions\Testing\TestAction::make('freeze')->table($card), ['reason' => 'Customer reported fraud']);

    expect($card->fresh()->status)->toBe('frozen')
        ->and(App\Models\AdminAuditLog::query()->where('action', 'card.freeze')->exists())->toBeTrue();
});

test('admin daily report command runs successfully', function () {
    $service = Mockery::mock(App\Services\StrowalletVirtualCardService::class);
    $service->shouldReceive('accountBalance')->andReturn(1250.50);
    app()->instance(App\Services\StrowalletVirtualCardService::class, $service);

    teamMember(Admin::OWNER);

    $this->artisan('admin:daily-report')
        ->assertExitCode(0);
});

test('owner sends broadcast announcement and reaches users', function () {
    $user1 = User::factory()->create();
    $user2 = User::factory()->create();

    $owner = teamMember(Admin::OWNER);

    Livewire\Livewire::actingAs($owner, 'admin')
        ->test(App\Filament\Resources\Broadcasts\Pages\CreateBroadcast::class)
        ->fillForm([
            'audience' => 'everyone',
            'title' => 'Scheduled Maintenance',
            'message' => 'System will be updated tonight at 2 AM.',
        ])
        ->call('create')
        ->assertHasNoFormErrors();

    $broadcast = App\Models\AdminBroadcast::latest('id')->first();
    expect($broadcast)->not->toBeNull()
        ->and($broadcast->title)->toBe('Scheduled Maintenance');

    // Run the job
    (new App\Jobs\SendAdminBroadcast($broadcast->id))->handle(app(App\Services\UserNotificationService::class));

    expect($broadcast->fresh()->finished_at)->not->toBeNull()
        ->and($broadcast->fresh()->recipients)->toBeGreaterThanOrEqual(2)
        ->and(App\Models\AdminAuditLog::query()->where('action', 'broadcast.send')->exists())->toBeTrue();
});

test('analytics widgets render cleanly for authorized admins', function () {
    $owner = teamMember(Admin::OWNER);

    Livewire\Livewire::actingAs($owner, 'admin')
        ->test(App\Filament\Widgets\GrowthChart::class)
        ->assertSuccessful();

    Livewire\Livewire::actingAs($owner, 'admin')
        ->test(App\Filament\Widgets\MoneyChart::class)
        ->assertSuccessful();

    Livewire\Livewire::actingAs($owner, 'admin')
        ->test(App\Filament\Widgets\PopularServicesChart::class)
        ->assertSuccessful();
});
