<?php

use App\Filament\Resources\ContactMessages\Pages\ListContactMessages;
use App\Filament\Resources\Customers\Pages\ViewCustomer;
use App\Models\Admin;
use App\Models\AdminAuditLog;
use App\Models\ContactMessage;
use App\Models\Transaction;
use App\Models\User;
use App\Models\Wallet;
use App\Services\WalletFlowService;
use Livewire\Livewire;

uses(Illuminate\Foundation\Testing\RefreshDatabase::class);

function tierOneAdmin(string $role): Admin
{
    $admin = Admin::query()->create([
        'name' => ucfirst($role),
        'email' => $role.'@nyzen.test',
        'password' => 'a-long-password-123',
        'role' => $role,
        'is_active' => true,
    ]);
    $admin->saveAppAuthenticationSecret('JBSWY3DPEHPK3PXP');

    return $admin;
}

test('support and owner can view contact messages inbox and resolve an inquiry', function () {
    $owner = tierOneAdmin(Admin::OWNER);

    $msg = ContactMessage::query()->create([
        'topic' => 'business',
        'name' => 'Alice Cooper',
        'email' => 'alice@partner.example',
        'message' => 'We would like to partner with NyZen for cross-border payroll.',
        'ip' => '192.168.1.100',
    ]);

    Livewire::actingAs($owner, 'admin')
        ->test(ListContactMessages::class)
        ->assertSuccessful()
        ->assertCanSeeTableRecords([$msg])
        ->callTableAction('resolve', $msg);

    expect($msg->fresh()->handled_at)->not->toBeNull()
        ->and(AdminAuditLog::query()->where('action', 'contact_message.resolve')->exists())->toBeTrue();

    // Reopen inquiry
    Livewire::actingAs($owner, 'admin')
        ->test(ListContactMessages::class)
        ->callTableAction('reopen', $msg);

    expect($msg->fresh()->handled_at)->toBeNull()
        ->and(AdminAuditLog::query()->where('action', 'contact_message.reopen')->exists())->toBeTrue();
});

test('owner and operations can manually adjust customer wallet balance with audit trail', function () {
    $owner = tierOneAdmin(Admin::OWNER);

    $user = User::factory()->create([
        'email' => 'customer_adj@example.com',
        'account_status' => 'active',
    ]);

    $walletFlow = app(WalletFlowService::class);
    $wallet = $walletFlow->walletFor($user, 'USD');

    // Credit $150.00 USD
    Livewire::actingAs($owner, 'admin')
        ->test(ViewCustomer::class, ['record' => $user->getKey()])
        ->callAction('adjustBalance', [
            'currency' => 'USD',
            'direction' => 'credit',
            'amount' => 150.00,
            'reason' => 'Compensation refund for failed deposit reference #REF-99',
        ])
        ->assertHasNoActionErrors();

    expect((float) $wallet->fresh()->balance)->toBe(150.00);

    // Verify transaction record
    $tx = Transaction::query()->where('user_id', $user->id)->latest('id')->first();
    expect($tx)->not->toBeNull()
        ->and((float) $tx->amount)->toBe(150.00)
        ->and($tx->type)->toBe('adjustment')
        ->and($tx->direction)->toBe('credit');

    // Verify audit log
    expect(AdminAuditLog::query()->where('action', 'customer.balance_adjustment')->exists())->toBeTrue();

    // Debit $50.00 USD
    Livewire::actingAs($owner, 'admin')
        ->test(ViewCustomer::class, ['record' => $user->getKey()])
        ->callAction('adjustBalance', [
            'currency' => 'USD',
            'direction' => 'debit',
            'amount' => 50.00,
            'reason' => 'Correction for duplicate credit',
        ])
        ->assertHasNoActionErrors();

    expect((float) $wallet->fresh()->balance)->toBe(100.00);
});

test('support role cannot perform manual balance adjustments', function () {
    $support = tierOneAdmin(Admin::SUPPORT);

    $user = User::factory()->create([
        'account_status' => 'active',
    ]);

    Livewire::actingAs($support, 'admin')
        ->test(ViewCustomer::class, ['record' => $user->getKey()])
        ->assertActionHidden('adjustBalance');
});
