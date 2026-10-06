<?php

use App\Filament\Resources\AirtimeTopups\Pages\ListAirtimeTopups;
use App\Filament\Resources\FxQuotes\Pages\ListFxQuotes;
use App\Filament\Resources\JournalEntries\Pages\ListJournalEntries;
use App\Filament\Resources\LedgerAccounts\Pages\ListLedgerAccounts;
use App\Filament\Resources\PaymentLinks\Pages\ListPaymentLinks;
use App\Filament\Resources\ReconciliationIssues\Pages\ListReconciliationIssues;
use App\Filament\Resources\RequestMoneys\Pages\ListRequestMoneys;
use App\Filament\Resources\StatementIssues\Pages\ListStatementIssues;
use App\Filament\Resources\Waitlist\Pages\ListWaitlist;
use App\Models\Admin;
use App\Models\AdminAuditLog;
use App\Models\AirtimeTopup;
use App\Models\FxQuote;
use App\Models\JournalEntry;
use App\Models\LedgerAccount;
use App\Models\PaymentLink;
use App\Models\ReconciliationIssue;
use App\Models\RequestMoney;
use App\Models\StatementIssue;
use App\Models\User;
use App\Models\WaitlistEntry;
use Filament\Actions\Testing\TestAction;
use Livewire\Livewire;

uses(Illuminate\Foundation\Testing\RefreshDatabase::class);

function testAdmin(string $role = Admin::OWNER): Admin
{
    $admin = Admin::query()->create([
        'name' => 'Test '.ucfirst($role),
        'email' => $role.'_'.uniqid().'@nyzen.test',
        'password' => 'a-long-password-123',
        'role' => $role,
        'is_active' => true,
    ]);
    $admin->saveAppAuthenticationSecret('JBSWY3DPEHPK3PXP');

    return $admin;
}

test('owner can view and inspect all fintech operational resources', function () {
    $owner = testAdmin(Admin::OWNER);
    $user = User::factory()->create();

    // 1. Airtime Topup
    $topup = AirtimeTopup::query()->create([
        'user_id' => $user->id,
        'reference' => 'AT-TEST-001',
        'status' => 'pending',
        'recipient_mobile' => '+8801700000000',
        'operator_name' => 'Grameenphone',
        'source_currency' => 'USD',
        'source_amount' => 10,
        'source_fee' => 0.5,
        'source_total_debit' => 10.5,
        'delivered_currency' => 'BDT',
        'delivered_amount' => 1200,
    ]);

    Livewire::actingAs($owner, 'admin')
        ->test(ListAirtimeTopups::class)
        ->assertSuccessful()
        ->callAction(TestAction::make('markCompleted')->table($topup));

    expect($topup->fresh()->status)->toBe('completed')
        ->and(AdminAuditLog::query()->where('action', 'airtime.complete')->exists())->toBeTrue();

    // 2. Payment Link
    $link = PaymentLink::query()->create([
        'user_id' => $user->id,
        'slug' => 'test-invoice-99',
        'amount' => 50,
        'currency' => 'USD',
        'note' => 'Logo design fee',
        'status' => PaymentLink::STATUS_ACTIVE,
    ]);

    Livewire::actingAs($owner, 'admin')
        ->test(ListPaymentLinks::class)
        ->assertSuccessful()
        ->callAction(TestAction::make('deactivate')->table($link));

    expect($link->fresh()->status)->toBe(PaymentLink::STATUS_INACTIVE)
        ->and(AdminAuditLog::query()->where('action', 'payment_link.deactivate')->exists())->toBeTrue();

    // 3. Request Money
    RequestMoney::query()->create([
        'requester_id' => $user->id,
        'recipient_identifier' => 'friend@nyzen.one',
        'amount' => 25,
        'currency' => 'USD',
        'status' => 'pending',
        'reference' => 'REQ-001',
    ]);

    Livewire::actingAs($owner, 'admin')
        ->test(ListRequestMoneys::class)
        ->assertSuccessful();

    // 4. Ledger Account
    LedgerAccount::query()->create([
        'code' => 'SYS_TEST_TRANSIT',
        'kind' => LedgerAccount::KIND_SYSTEM,
        'purpose' => 'transit_test',
        'currency' => 'USD',
        'normal_balance' => 'debit',
        'balance_minor' => 10000,
    ]);

    Livewire::actingAs($owner, 'admin')
        ->test(ListLedgerAccounts::class)
        ->assertSuccessful();

    // 5. Journal Entry
    JournalEntry::query()->create([
        'reference' => 'JE-TEST-001',
        'type' => 'transfer',
        'description' => 'Test system journal entry',
        'posted_at' => now(),
    ]);

    Livewire::actingAs($owner, 'admin')
        ->test(ListJournalEntries::class)
        ->assertSuccessful();

    // 6. FX Quote
    FxQuote::query()->create([
        'uuid' => 'FX-QUOTE-001',
        'user_id' => $user->id,
        'from_currency' => 'USD',
        'to_currency' => 'BDT',
        'sell_minor' => 10000,
        'buy_minor' => 1220000,
        'spread_minor' => 50,
        'mid_rate' => '122.50',
        'customer_rate' => '122.00',
        'spread_percent' => '0.50',
        'status' => FxQuote::STATUS_CONVERTED,
        'expires_at' => now()->addMinutes(10),
        'converted_at' => now(),
    ]);

    Livewire::actingAs($owner, 'admin')
        ->test(ListFxQuotes::class)
        ->assertSuccessful();

    // 7. Statement Issue
    StatementIssue::query()->create([
        'statement_no' => 'STMT-2026-001',
        'user_id' => $user->id,
        'currency' => 'USD',
        'period_start' => now()->subMonth(),
        'period_end' => now(),
        'opening_balance' => 100,
        'closing_balance' => 250,
        'money_in' => 200,
        'money_out' => 50,
        'transaction_count' => 5,
        'seal' => 'TESTSEAL12345',
    ]);

    Livewire::actingAs($owner, 'admin')
        ->test(ListStatementIssues::class)
        ->assertSuccessful();

    // 8. Reconciliation Issue
    $issue = ReconciliationIssue::query()->create([
        'issue_key' => 'RECON-KEY-001',
        'domain_type' => 'ziiropay',
        'issue_code' => 'FLOAT_MISMATCH',
        'severity' => 'medium',
        'message' => 'Discrepancy detected in provider float',
        'first_seen_at' => now(),
    ]);

    Livewire::actingAs($owner, 'admin')
        ->test(ListReconciliationIssues::class)
        ->assertSuccessful()
        ->callAction(TestAction::make('resolve')->table($issue), ['resolution_note' => 'Checked with provider and balanced.']);

    expect($issue->fresh()->resolved_at)->not->toBeNull()
        ->and(AdminAuditLog::query()->where('action', 'reconciliation.resolve')->exists())->toBeTrue();

    // 9. Waitlist Entry
    WaitlistEntry::query()->create([
        'email' => 'early@nyzen.one',
        'name' => 'Early Adopter',
        'referral_code' => 'EARLY1',
        'referrals_count' => 3,
    ]);

    Livewire::actingAs($owner, 'admin')
        ->test(ListWaitlist::class)
        ->assertSuccessful();
});
