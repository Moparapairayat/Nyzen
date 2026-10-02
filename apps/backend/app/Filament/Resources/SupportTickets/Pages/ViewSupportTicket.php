<?php

namespace App\Filament\Resources\SupportTickets\Pages;

use App\Filament\Resources\SupportTickets\SupportTicketResource;
use App\Models\SupportTicket;
use App\Models\SupportTicketReply;
use App\Models\User;
use App\Services\UserNotificationService;
use App\Support\AdminAudit;
use Filament\Actions\Action;
use Filament\Forms\Components\Textarea;
use Filament\Notifications\Notification;
use Filament\Resources\Pages\ViewRecord;
use Filament\Support\Icons\Heroicon;

/**
 * One ticket: the team replies (the customer sees it in the app as NyZen Support and is told),
 * closes it, or opens it again.
 */
class ViewSupportTicket extends ViewRecord
{
    protected static string $resource = SupportTicketResource::class;

    protected function getHeaderActions(): array
    {
        $canReply = fn (): bool => AdminAudit::may('tickets.reply');

        return [
            Action::make('reply')
                ->label('Reply')
                ->icon(Heroicon::OutlinedPaperAirplane)
                ->visible($canReply)
                ->schema([
                    Textarea::make('message')->label('Your reply')->required()->rows(6)->maxLength(4000),
                ])
                ->action(function (array $data): void {
                    $ticket = $this->ticket();
                    $admin = AdminAudit::admin();
                    SupportTicketReply::query()->create([
                        'support_ticket_id' => $ticket->id,
                        'user_id' => null,
                        'sender_type' => 'SUPPORT',
                        'message' => trim((string) $data['message']),
                        'meta' => ['admin_id' => $admin?->id, 'admin_name' => $admin?->name],
                    ]);
                    $ticket->update(['status' => 'ANSWERED', 'last_reply_at' => now(), 'closed_at' => null]);
                    $customer = User::query()->find($ticket->user_id);
                    if ($customer instanceof User) {
                        app(UserNotificationService::class)->notify($customer, 'Support replied', 'We answered your ticket '.$ticket->ticket.'.',
                            ['category' => 'support', 'type' => 'ticket_reply', 'reference' => $ticket->ticket],
                            ['category' => 'support', 'type' => 'ticket_reply']);
                    }
                    AdminAudit::record('ticket.reply', 'Replied to ticket '.$ticket->ticket, $ticket);
                    Notification::make()->title('Reply sent')->success()->send();
                    $this->refreshFormData([]);
                }),
            Action::make('close')
                ->label('Close')
                ->icon(Heroicon::OutlinedCheckCircle)
                ->color('gray')
                ->visible(fn (): bool => $canReply() && strtoupper((string) $this->ticket()->status) !== 'CLOSED')
                ->requiresConfirmation()
                ->action(function (): void {
                    $ticket = $this->ticket();
                    $ticket->update(['status' => 'CLOSED', 'closed_at' => now()]);
                    AdminAudit::record('ticket.close', 'Closed ticket '.$ticket->ticket, $ticket);
                    Notification::make()->title('Ticket closed')->success()->send();
                }),
            Action::make('reopen')
                ->label('Open again')
                ->icon(Heroicon::OutlinedArrowPath)
                ->color('gray')
                ->visible(fn (): bool => $canReply() && strtoupper((string) $this->ticket()->status) === 'CLOSED')
                ->action(function (): void {
                    $ticket = $this->ticket();
                    $ticket->update(['status' => 'OPEN', 'closed_at' => null]);
                    AdminAudit::record('ticket.reopen', 'Opened ticket '.$ticket->ticket.' again', $ticket);
                }),
        ];
    }

    private function ticket(): SupportTicket
    {
        /** @var SupportTicket $ticket */
        $ticket = $this->getRecord();

        return $ticket;
    }
}
