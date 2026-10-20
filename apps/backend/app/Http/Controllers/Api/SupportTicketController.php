<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SupportTicket;
use App\Models\SupportTicketAttachment;
use App\Models\SupportTicketReply;
use App\Support\MediaStorage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class SupportTicketController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'page' => ['nullable', 'integer', 'min:1'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $limit = (int) ($validated['limit'] ?? 20);
        $rows = SupportTicket::query()
            ->where('user_id', $request->user()->id)
            ->latest('id')
            ->paginate($limit);

        return response()->json([
            'tickets' => collect($rows->items())
                ->map(fn (SupportTicket $ticket): array => $this->serializeTicket($ticket))
                ->values(),
            'pagination' => [
                'current_page' => $rows->currentPage(),
                'last_page' => $rows->lastPage(),
                'total' => $rows->total(),
                'per_page' => $rows->perPage(),
            ],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'subject' => ['required', 'string', 'max:190'],
            'message' => ['required', 'string', 'max:5000'],
            'priority' => ['nullable', 'in:LOW,MEDIUM,HIGH'],
            'attachments' => ['nullable', 'array', 'max:5'],
            'attachments.*' => ['string', 'max:80'],
        ]);

        $ticket = SupportTicket::create([
            'user_id' => $request->user()->id,
            'ticket' => $this->generateTicketCode(),
            'subject' => trim((string) $validated['subject']),
            'priority' => strtoupper((string) ($validated['priority'] ?? 'MEDIUM')),
            'status' => 'OPEN',
            'last_reply_at' => now(),
            'meta' => [],
        ]);

        $attachmentKeys = array_values(array_filter((array) ($validated['attachments'] ?? [])));
        $reply = SupportTicketReply::create([
            'support_ticket_id' => $ticket->id,
            'user_id' => $request->user()->id,
            'sender_type' => 'USER',
            'message' => trim((string) $validated['message']),
            'attachments' => $attachmentKeys,
            'meta' => [],
        ]);

        $this->attachUploadedFiles($request->user()->id, $attachmentKeys, $ticket, $reply);

        return response()->json([
            'ticket' => $this->serializeTicket($ticket->fresh() ?? $ticket),
            'reply' => $this->serializeReply($reply->fresh() ?? $reply, $request->user()->id),
        ], 201);
    }

    public function view(Request $request, string $id): JsonResponse
    {
        $ticket = $this->findTicket($request, $id);
        $ticket->load(['replies.attachmentItems', 'replies.user']);

        return response()->json([
            'ticket' => $this->serializeTicket($ticket),
            'replies' => $ticket->replies->map(
                fn (SupportTicketReply $reply): array => $this->serializeReply($reply, $request->user()->id),
            )->values(),
        ]);
    }

    public function reply(Request $request, string $id): JsonResponse
    {
        $validated = $request->validate([
            'message' => ['required', 'string', 'max:5000'],
            'attachments' => ['nullable', 'array', 'max:5'],
            'attachments.*' => ['string', 'max:80'],
        ]);

        $ticket = $this->findTicket($request, $id);
        if (strtoupper((string) $ticket->status) === 'CLOSED') {
            return response()->json([
                'message' => 'This ticket is already closed.',
            ], 422);
        }

        $attachmentKeys = array_values(array_filter((array) ($validated['attachments'] ?? [])));
        $reply = SupportTicketReply::create([
            'support_ticket_id' => $ticket->id,
            'user_id' => $request->user()->id,
            'sender_type' => 'USER',
            'message' => trim((string) $validated['message']),
            'attachments' => $attachmentKeys,
            'meta' => [],
        ]);

        $this->attachUploadedFiles($request->user()->id, $attachmentKeys, $ticket, $reply);

        $ticket->update([
            'status' => 'OPEN',
            'closed_at' => null,
            'last_reply_at' => now(),
        ]);

        return response()->json([
            'ok' => true,
            'ticket' => $this->serializeTicket($ticket->fresh() ?? $ticket),
            'reply' => $this->serializeReply($reply->fresh() ?? $reply, $request->user()->id),
        ]);
    }

    public function close(Request $request, string $id): JsonResponse
    {
        $ticket = $this->findTicket($request, $id);
        if (strtoupper((string) $ticket->status) !== 'CLOSED') {
            $ticket->update([
                'status' => 'CLOSED',
                'closed_at' => now(),
                'last_reply_at' => now(),
            ]);
        }

        return response()->json([
            'ok' => true,
            'ticket' => $this->serializeTicket($ticket->fresh() ?? $ticket),
        ]);
    }

    public function upload(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'file' => [
                'required',
                'file',
                'max:8192',
                'mimetypes:image/jpeg,image/png,image/webp,image/heic,image/heif,image/gif,application/pdf,text/plain',
            ],
        ]);

        $file = $validated['file'];
        // Support files can hold IDs and statements, so they go to the private disk.
        $path = $file->storeAs('support/attachments', Str::uuid().'.'.($file->extension() ?: 'bin'), MediaStorage::privateDisk());

        $attachment = SupportTicketAttachment::create([
            'attachment_key' => 'att-'.Str::lower(Str::random(24)),
            'user_id' => $request->user()->id,
            'name' => $file->getClientOriginalName() ?: ('attachment-'.time()),
            'storage_path' => $path,
            'content_type' => $file->getClientMimeType() ?: $file->getMimeType(),
            'size' => $file->getSize(),
            'is_temporary' => true,
            'meta' => [],
        ]);

        return response()->json([
            'attachment' => $this->serializeAttachment($attachment),
        ], 201);
    }

    public function download(Request $request, string $id): JsonResponse
    {
        $attachment = SupportTicketAttachment::query()
            ->where('attachment_key', trim($id))
            ->where('user_id', $request->user()->id)
            ->firstOrFail();

        return response()->json([
            'attachment' => $this->serializeAttachment($attachment),
        ]);
    }

    private function findTicket(Request $request, string $id): SupportTicket
    {
        $lookup = trim(urldecode($id));

        return SupportTicket::query()
            ->where('user_id', $request->user()->id)
            ->where(function ($builder) use ($lookup): void {
                $builder->where('ticket', $lookup)
                    ->orWhere('id', $lookup);
            })
            ->firstOrFail();
    }

    private function generateTicketCode(): string
    {
        do {
            $ticket = 'TKT-'.strtoupper(Str::random(8));
        } while (SupportTicket::query()->where('ticket', $ticket)->exists());

        return $ticket;
    }

    /**
     * @param  array<int, string>  $keys
     */
    private function attachUploadedFiles(
        int $userId,
        array $keys,
        SupportTicket $ticket,
        SupportTicketReply $reply,
    ): void {
        if ($keys === []) {
            return;
        }

        SupportTicketAttachment::query()
            ->where('user_id', $userId)
            ->whereIn('attachment_key', $keys)
            ->update([
                'support_ticket_id' => $ticket->id,
                'support_ticket_reply_id' => $reply->id,
                'is_temporary' => false,
            ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeTicket(SupportTicket $ticket): array
    {
        $priority = strtoupper((string) $ticket->priority);
        $status = strtoupper((string) $ticket->status);

        return [
            'id' => $ticket->id,
            'ticket' => $ticket->ticket,
            'subject' => $ticket->subject,
            'priority' => $priority,
            'priority_text' => ucfirst(strtolower($priority)),
            'status' => $status,
            'status_text' => ucfirst(strtolower($status)),
            'created_at' => optional($ticket->created_at)?->toIso8601String(),
            'created_at_diff' => optional($ticket->created_at)?->diffForHumans(),
            'last_reply_at' => optional($ticket->last_reply_at)?->toIso8601String(),
            'last_reply' => optional($ticket->last_reply_at ?: $ticket->updated_at)?->diffForHumans(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeReply(SupportTicketReply $reply, int $currentUserId): array
    {
        $isMine = (int) ($reply->user_id ?? 0) === $currentUserId;
        $senderName = $isMine ? 'You' : ((string) optional($reply->user)->name ?: 'Support');
        $senderUsername = $isMine ? 'you' : ((string) optional($reply->user)->username ?: 'support');
        $attachments = $reply->relationLoaded('attachmentItems')
            ? $reply->attachmentItems
            : $reply->attachmentItems()->get();

        return [
            'id' => $reply->id,
            'message' => $reply->message,
            'sender' => [
                'id' => $reply->user_id,
                'name' => $senderName,
                'username' => $senderUsername,
                'type' => strtoupper((string) $reply->sender_type),
            ],
            'attachments' => $attachments
                ->map(fn (SupportTicketAttachment $attachment): array => $this->serializeAttachment($attachment))
                ->values(),
            'created_at' => optional($reply->created_at)?->toIso8601String(),
            'created_at_diff' => optional($reply->created_at)?->diffForHumans(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeAttachment(SupportTicketAttachment $attachment): array
    {
        return [
            'key' => $attachment->attachment_key,
            'name' => $attachment->name,
            // A fresh link each time the ticket is loaded, which stops working after a few minutes.
            'url' => MediaStorage::temporaryUrl($attachment->storage_path),
            'content_type' => $attachment->content_type,
            'size' => $attachment->size,
        ];
    }
}
