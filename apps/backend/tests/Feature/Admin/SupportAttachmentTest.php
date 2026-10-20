<?php

use App\Models\Admin;
use App\Models\AdminAuditLog;
use App\Models\SupportTicket;
use App\Models\SupportTicketAttachment;
use App\Models\SupportTicketReply;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

/*
 * The support team sees the files a customer attached to a ticket. Each opens through a fresh
 * short link from the private disk, and each opening is written to the audit log.
 */

beforeEach(function () {
    config(['filesystems.private_disk' => 'r2-private']);
    Storage::fake('r2-private');
    Storage::disk('r2-private')->buildTemporaryUrlsUsing(
        fn (string $path, $expiration) => "https://private.test/{$path}?expires=".$expiration->getTimestamp(),
    );
    Storage::disk('r2-private')->put('support/attachments/receipt.png', 'png');

    $customer = User::factory()->create();
    $this->ticket = SupportTicket::query()->create(['user_id' => $customer->id, 'ticket' => 'T-2001', 'subject' => 'Payment missing', 'priority' => 'HIGH', 'status' => 'OPEN', 'last_reply_at' => now()]);
    $reply = SupportTicketReply::query()->create(['support_ticket_id' => $this->ticket->id, 'user_id' => $customer->id, 'sender_type' => 'USER', 'message' => 'Here is my receipt']);
    $this->file = SupportTicketAttachment::query()->create([
        'attachment_key' => 'att-receipt', 'user_id' => $customer->id, 'support_ticket_id' => $this->ticket->id,
        'support_ticket_reply_id' => $reply->id, 'name' => 'receipt.png', 'storage_path' => 'support/attachments/receipt.png',
        'content_type' => 'image/png', 'size' => 2048, 'is_temporary' => false, 'meta' => [],
    ]);
});

function supportTeamMember(string $role): Admin
{
    $admin = Admin::query()->create(['name' => ucfirst($role), 'email' => $role.'@nyzen.test', 'password' => 'a-long-password-123', 'role' => $role, 'is_active' => true]);
    $admin->saveAppAuthenticationSecret('JBSWY3DPEHPK3PXP');

    return $admin;
}

it('shows the attachments on the ticket', function () {
    $this->actingAs(supportTeamMember(Admin::SUPPORT), 'admin')
        ->get('/admin/tickets/'.$this->ticket->id)
        ->assertOk()
        ->assertSee('receipt.png')
        ->assertSee('2 KB')
        ->assertSee('/admin/support-attachments/'.$this->file->id, escape: false);
});

it('opens a file through a short link and writes it down', function () {
    $support = supportTeamMember(Admin::SUPPORT);

    $response = $this->actingAs($support, 'admin')->get('/admin/support-attachments/'.$this->file->id);

    $response->assertRedirect();
    expect($response->headers->get('Location'))->toStartWith('https://private.test/support/attachments/receipt.png?expires=')
        ->and(AdminAuditLog::query()->where('action', 'ticket.attachment.open')->where('admin_id', $support->id)->exists())->toBeTrue();
});

it('keeps the files from anyone who may not read tickets', function () {
    $inactive = supportTeamMember(Admin::SUPPORT);
    $inactive->forceFill(['is_active' => false])->save();

    $this->actingAs($inactive, 'admin')->get('/admin/support-attachments/'.$this->file->id)->assertForbidden();
    expect(AdminAuditLog::query()->where('action', 'ticket.attachment.open')->exists())->toBeFalse();
});

it('sends visitors who are not signed in to the login page', function () {
    $this->get('/admin/support-attachments/'.$this->file->id)->assertRedirect('/admin/login');
});
