<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\SupportTicketAttachment;
use App\Support\AdminAudit;
use App\Support\MediaStorage;
use Illuminate\Http\RedirectResponse;

/**
 * Opens a file a customer attached to a support ticket. Support files can hold IDs and
 * statements, so each opening checks the team member may read tickets, is written to the
 * audit log, and hands out a fresh link that stops working after two minutes.
 */
class OpenSupportAttachmentController extends Controller
{
    public function __invoke(SupportTicketAttachment $attachment): RedirectResponse
    {
        abort_unless(AdminAudit::may('tickets.view'), 403);

        $url = MediaStorage::temporaryUrl($attachment->storage_path, 2);
        abort_if($url === null, 404);

        AdminAudit::record(
            'ticket.attachment.open',
            'Opened '.$attachment->name.' on ticket '.($attachment->ticket->ticket ?? '—'),
            $attachment->ticket,
            ['attachment_id' => $attachment->id],
        );

        return redirect()->away($url);
    }
}
