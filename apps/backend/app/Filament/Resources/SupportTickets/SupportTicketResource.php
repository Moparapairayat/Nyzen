<?php

namespace App\Filament\Resources\SupportTickets;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\SupportTickets\Pages\ListSupportTickets;
use App\Filament\Resources\SupportTickets\Pages\ViewSupportTicket;
use App\Models\SupportTicket;
use App\Models\SupportTicketReply;
use BackedEnum;
use Filament\Actions\ViewAction;
use Filament\Infolists\Components\RepeatableEntry;
use Filament\Infolists\Components\TextEntry;
use Filament\Resources\Resource;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use UnitEnum;

/** The support inbox: customers' tickets, the whole conversation, and the team's replies. */
class SupportTicketResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = SupportTicket::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedChatBubbleLeftRight;

    protected static string|UnitEnum|null $navigationGroup = 'Support';

    protected static ?string $navigationLabel = 'Tickets';

    protected static ?string $modelLabel = 'ticket';

    protected static ?string $slug = 'tickets';

    protected static ?string $recordTitleAttribute = 'ticket';

    public static function getGloballySearchableAttributes(): array
    {
        return ['ticket', 'subject'];
    }

    public static function getGlobalSearchResultDetails(\Illuminate\Database\Eloquent\Model $record): array
    {
        /** @var SupportTicket $record */
        return [
            'Subject' => $record->subject,
            'Status' => strtoupper((string) $record->status),
            'Customer' => $record->user?->name ?? '—',
        ];
    }

    protected static function ability(): string
    {
        return 'tickets.view';
    }

    public static function getNavigationBadge(): ?string
    {
        $open = SupportTicket::query()->where('status', 'OPEN')->count();

        return $open > 0 ? (string) $open : null;
    }

    public static function getNavigationBadgeColor(): ?string
    {
        return 'danger';
    }

    public static function statusColor(?string $status): string
    {
        return match (strtoupper((string) $status)) {
            'OPEN' => 'warning',
            'ANSWERED' => 'info',
            'CLOSED' => 'gray',
            default => 'gray',
        };
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('last_reply_at', 'desc')
            ->columns([
                TextColumn::make('ticket')->label('Ticket')->searchable()->copyable(),
                TextColumn::make('subject')->searchable()->limit(60)->wrap(),
                TextColumn::make('user.name')->label('Customer')->description(fn (SupportTicket $ticket): string => (string) $ticket->user?->email),
                TextColumn::make('priority')->badge()
                    ->color(fn (?string $state): string => in_array(strtoupper((string) $state), ['HIGH', 'URGENT'], true) ? 'danger' : 'gray'),
                TextColumn::make('status')->badge()->color(fn (?string $state): string => self::statusColor($state)),
                TextColumn::make('last_reply_at')->label('Last message')->since()->sortable(),
            ])
            ->filters([
                SelectFilter::make('status')
                    ->options(['OPEN' => 'Waiting for us', 'ANSWERED' => 'Answered', 'CLOSED' => 'Closed'])
                    ->default('OPEN'),
            ])
            ->recordActions([
                ViewAction::make()->label('Open'),
            ]);
    }

    public static function infolist(Schema $schema): Schema
    {
        return $schema->components([
            Section::make()->columns(4)->schema([
                TextEntry::make('ticket')->copyable(),
                TextEntry::make('user.name')->label('Customer'),
                TextEntry::make('priority')->badge(),
                TextEntry::make('status')->badge()->color(fn (?string $state): string => self::statusColor($state)),
                TextEntry::make('subject')->columnSpanFull(),
            ]),
            Section::make('Conversation')->schema([
                RepeatableEntry::make('replies')->label('')
                    ->state(fn (SupportTicket $ticket) => $ticket->replies()->oldest('id')->get())
                    ->schema([
                        TextEntry::make('from')->label('')
                            ->state(fn (SupportTicketReply $reply): string => strtoupper((string) $reply->sender_type) === 'USER'
                                ? (string) ($reply->user?->name ?? 'Customer')
                                : 'NyZen Support'.(data_get($reply->meta, 'admin_name') ? ' ('.data_get($reply->meta, 'admin_name').')' : ''))
                            ->weight('bold')
                            ->color(fn (SupportTicketReply $reply): string => strtoupper((string) $reply->sender_type) === 'USER' ? 'gray' : 'primary'),
                        TextEntry::make('message')->label('')->prose(),
                        TextEntry::make('created_at')->label('')->since()->color('gray'),
                    ]),
            ]),
        ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListSupportTickets::route('/'),
            'view' => ViewSupportTicket::route('/{record}'),
        ];
    }
}
