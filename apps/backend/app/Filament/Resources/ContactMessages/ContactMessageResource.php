<?php

namespace App\Filament\Resources\ContactMessages;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\ContactMessages\Pages\ListContactMessages;
use App\Filament\Resources\ContactMessages\Pages\ViewContactMessage;
use App\Models\ContactMessage;
use App\Support\AdminAudit;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Actions\ViewAction;
use Filament\Infolists\Components\TextEntry;
use Filament\Notifications\Notification;
use Filament\Resources\Resource;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use UnitEnum;

/** Contact messages: website inquiries from potential users, business partners and press. */
class ContactMessageResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = ContactMessage::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedEnvelope;

    protected static string|UnitEnum|null $navigationGroup = 'Support';

    protected static ?string $navigationLabel = 'Contact Inquiries';

    protected static ?string $modelLabel = 'inquiry';

    protected static ?string $pluralModelLabel = 'contact inquiries';

    protected static ?string $slug = 'contact-inquiries';

    protected static ?int $navigationSort = 2;

    protected static function ability(): string
    {
        return 'tickets.view';
    }

    public static function getNavigationBadge(): ?string
    {
        $unhandled = ContactMessage::query()->whereNull('handled_at')->count();

        return $unhandled > 0 ? (string) $unhandled : null;
    }

    public static function getNavigationBadgeColor(): ?string
    {
        return 'warning';
    }

    public static function topicColor(?string $topic): string
    {
        return match (strtolower((string) $topic)) {
            'security' => 'danger',
            'business' => 'info',
            'account' => 'warning',
            'press' => 'purple',
            default => 'gray',
        };
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('id', 'desc')
            ->columns([
                TextColumn::make('id')->label('#')->sortable(),
                TextColumn::make('created_at')->label('Received')->since()->sortable(),
                TextColumn::make('topic')->label('Topic')->badge()
                    ->formatStateUsing(fn (?string $state): string => ucfirst((string) $state))
                    ->color(fn (?string $state): string => self::topicColor($state)),
                TextColumn::make('name')->label('Sender')->searchable()->placeholder('Anonymous')
                    ->description(fn (ContactMessage $record): string => $record->email),
                TextColumn::make('message')->label('Message')->limit(50)->wrap(),
                TextColumn::make('status')->label('Status')->badge()
                    ->state(fn (ContactMessage $record): string => $record->handled_at ? 'Resolved' : 'Pending')
                    ->color(fn (string $state): string => $state === 'Resolved' ? 'success' : 'warning'),
                TextColumn::make('handled_at')->label('Resolved')->since()->placeholder('Pending')->toggleable(isToggledHiddenByDefault: true),
            ])
            ->filters([
                SelectFilter::make('status')
                    ->label('Status')
                    ->options([
                        'pending' => 'Pending',
                        'resolved' => 'Resolved',
                    ])
                    ->query(function ($query, array $data) {
                        return match ($data['value'] ?? null) {
                            'pending' => $query->whereNull('handled_at'),
                            'resolved' => $query->whereNotNull('handled_at'),
                            default => $query,
                        };
                    }),
                SelectFilter::make('topic')
                    ->options(collect(ContactMessage::TOPICS)->mapWithKeys(fn (string $topic): array => [$topic => ucfirst($topic)])->all()),
            ])
            ->recordActions([
                ViewAction::make()->label('Open'),
                Action::make('resolve')
                    ->label('Resolve')
                    ->icon(Heroicon::OutlinedCheckCircle)
                    ->color('success')
                    ->visible(fn (ContactMessage $record): bool => $record->handled_at === null)
                    ->action(function (ContactMessage $record): void {
                        $record->forceFill(['handled_at' => now()])->save();
                        AdminAudit::record('contact_message.resolve', 'Resolved contact inquiry #'.$record->id, $record);
                        Notification::make()->title('Inquiry marked as resolved')->success()->send();
                    }),
                Action::make('reopen')
                    ->label('Reopen')
                    ->icon(Heroicon::OutlinedArrowPath)
                    ->color('gray')
                    ->visible(fn (ContactMessage $record): bool => $record->handled_at !== null)
                    ->action(function (ContactMessage $record): void {
                        $record->forceFill(['handled_at' => null])->save();
                        AdminAudit::record('contact_message.reopen', 'Reopened contact inquiry #'.$record->id, $record);
                        Notification::make()->title('Inquiry reopened')->send();
                    }),
            ]);
    }

    public static function infolist(Schema $schema): Schema
    {
        return $schema->components([
            Section::make('Inquiry Details')->columns(3)->schema([
                TextEntry::make('topic')->label('Topic')->badge()
                    ->formatStateUsing(fn (?string $state): string => ucfirst((string) $state))
                    ->color(fn (?string $state): string => self::topicColor($state)),
                TextEntry::make('status')->label('Status')->badge()
                    ->state(fn (ContactMessage $record): string => $record->handled_at ? 'Resolved' : 'Pending')
                    ->color(fn (string $state): string => $state === 'Resolved' ? 'success' : 'warning'),
                TextEntry::make('created_at')->label('Received')->dateTime(),
                TextEntry::make('name')->label('Sender name')->placeholder('Anonymous'),
                TextEntry::make('email')->label('Email address')->copyable(),
                TextEntry::make('ip')->label('Origin IP')->placeholder('Unknown'),
                TextEntry::make('handled_at')->label('Resolved at')->dateTime()->placeholder('Pending resolution'),
            ]),
            Section::make('Message')->schema([
                TextEntry::make('message')->label('')->prose(),
            ]),
        ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListContactMessages::route('/'),
            'view' => ViewContactMessage::route('/{record}'),
        ];
    }
}
