<?php

namespace App\Filament\Resources\MfsTransfers;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\MfsTransfers\Pages\ListMfsTransfers;
use App\Models\MfsTransfer;
use App\Services\MfsLifecycleService;
use App\Support\AdminAudit;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Notifications\Notification;
use Filament\Resources\Resource;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use Illuminate\Validation\ValidationException;
use UnitEnum;

/**
 * Mobile wallet transfers (bKash, Nagad, …) sent by hand: start one, mark it arrived with the
 * wallet's own transaction ID, or fail it (the sender is refunded). Same as `mfs:set-status`.
 */
class MfsTransferResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = MfsTransfer::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedDevicePhoneMobile;

    protected static string|UnitEnum|null $navigationGroup = 'Needs attention';

    protected static ?string $navigationLabel = 'Mobile wallet transfers';

    protected static ?string $modelLabel = 'mobile wallet transfer';

    protected static ?string $slug = 'mfs-transfers';

    protected static ?int $navigationSort = 3;

    private const OPEN = ['pending', 'pending_review', 'processing'];

    protected static function ability(): string
    {
        return 'money.queues';
    }

    public static function getNavigationBadge(): ?string
    {
        $waiting = MfsTransfer::query()->whereIn('status', self::OPEN)->count();

        return $waiting > 0 ? (string) $waiting : null;
    }

    public static function getNavigationBadgeColor(): ?string
    {
        return 'warning';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('id')
            ->columns([
                TextColumn::make('reference')->label('Reference')->copyable()->searchable(),
                TextColumn::make('provider')->label('Wallet')->formatStateUsing(fn (?string $state): string => ucfirst((string) $state)),
                TextColumn::make('recipient_mobile')->label('Send to')->copyable()
                    ->description(fn (MfsTransfer $record): string => (string) $record->recipient_name),
                TextColumn::make('payout_amount')->label('Send')
                    ->formatStateUsing(fn ($state, MfsTransfer $record): string => number_format((float) $state, 2).' '.$record->payout_currency),
                TextColumn::make('status')->badge()
                    ->formatStateUsing(fn (string $state): string => match ($state) {
                        'processing' => 'sending',
                        'pending', 'pending_review' => 'waiting',
                        default => $state,
                    })
                    ->color(fn (string $state): string => match ($state) {
                        'completed' => 'success',
                        'processing' => 'info',
                        'failed', 'refunded' => 'danger',
                        default => 'warning',
                    }),
                TextColumn::make('user.name')->label('Sender')->toggleable(isToggledHiddenByDefault: true),
                TextColumn::make('created_at')->label('Asked')->since(),
            ])
            ->filters([
                SelectFilter::make('status')->label('State')
                    ->options(['open' => 'Waiting or sending', 'completed' => 'Arrived', 'failed' => 'Failed'])
                    ->default('open')
                    ->query(fn ($query, array $data) => match ($data['value'] ?? null) {
                        'open' => $query->whereIn('status', self::OPEN),
                        'completed' => $query->where('status', 'completed'),
                        'failed' => $query->whereIn('status', ['failed', 'refunded']),
                        default => $query,
                    }),
            ])
            ->recordActions([
                Action::make('start')
                    ->label('I’m sending it')
                    ->icon(Heroicon::OutlinedPaperAirplane)
                    ->color('info')
                    ->visible(fn (MfsTransfer $record): bool => in_array($record->status, ['pending', 'pending_review'], true))
                    ->requiresConfirmation()
                    ->action(fn (MfsTransfer $record) => self::move($record, 'processing')),
                Action::make('complete')
                    ->label('It arrived')
                    ->icon(Heroicon::OutlinedCheck)
                    ->color('success')
                    ->visible(fn (MfsTransfer $record): bool => in_array($record->status, self::OPEN, true))
                    ->schema([
                        TextInput::make('provider_ref')->label('The wallet’s transaction ID')->required()->maxLength(120),
                    ])
                    ->action(fn (MfsTransfer $record, array $data) => self::move($record, 'completed', providerRef: (string) $data['provider_ref'])),
                Action::make('fail')
                    ->label('Can’t send')
                    ->icon(Heroicon::OutlinedXMark)
                    ->color('danger')
                    ->visible(fn (MfsTransfer $record): bool => in_array($record->status, self::OPEN, true))
                    ->modalDescription('The sender gets everything back, fee included.')
                    ->schema([
                        Textarea::make('note')->label('Why (shown to the sender)')->required()->maxLength(180),
                    ])
                    ->action(fn (MfsTransfer $record, array $data) => self::move($record, 'failed', note: (string) $data['note'])),
            ]);
    }

    private static function move(MfsTransfer $record, string $status, ?string $note = null, string $providerRef = ''): void
    {
        try {
            $updated = app(MfsLifecycleService::class)->manuallySetStatus($record, $status, $note, 'ops', $providerRef);
        } catch (ValidationException $exception) {
            Notification::make()->title((string) (collect($exception->errors())->flatten()->first() ?? $exception->getMessage()))->danger()->send();

            return;
        }
        AdminAudit::record('mfs.'.$status, sprintf('Mobile wallet transfer %s marked %s', $record->reference, $status), $record, array_filter([
            'provider_ref' => $providerRef ?: null, 'note' => $note,
        ]));
        Notification::make()->title('Transfer is now '.strtolower((string) $updated->status))->success()->send();
    }

    public static function getPages(): array
    {
        return [
            'index' => ListMfsTransfers::route('/'),
        ];
    }
}
