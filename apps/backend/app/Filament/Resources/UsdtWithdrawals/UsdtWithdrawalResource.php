<?php

namespace App\Filament\Resources\UsdtWithdrawals;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\UsdtWithdrawals\Pages\ListUsdtWithdrawals;
use App\Models\UsdtWithdrawal;
use App\Services\UsdtSendService;
use App\Support\AdminAudit;
use App\Support\UsdtNetworks;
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
use RuntimeException;
use UnitEnum;

/**
 * USDT customers sent out. Ones that wait for a person (large, a sub-account that holds too
 * little, or no clear answer from ZiiroPay) are sent from here or paid back.
 */
class UsdtWithdrawalResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = UsdtWithdrawal::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedArrowUpRight;

    protected static string|UnitEnum|null $navigationGroup = 'Needs attention';

    protected static ?string $navigationLabel = 'Send out (USDT)';

    protected static ?string $modelLabel = 'USDT send';

    protected static ?int $navigationSort = 2;

    protected static function ability(): string
    {
        return 'money.queues';
    }

    public static function getNavigationBadge(): ?string
    {
        $waiting = UsdtWithdrawal::query()->needingAPerson()->count();

        return $waiting > 0 ? (string) $waiting : null;
    }

    public static function getNavigationBadgeColor(): ?string
    {
        return 'warning';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('id', 'desc')
            ->columns([
                TextColumn::make('id')->label('#'),
                TextColumn::make('user.name')->label('Customer')
                    ->description(fn (UsdtWithdrawal $record): string => (string) $record->user?->email)
                    ->searchable(),
                TextColumn::make('amount')->label('Amount')
                    ->formatStateUsing(fn ($state): string => number_format((float) $state, 2).' USDT')
                    ->description(fn (UsdtWithdrawal $record): string => sprintf('fee %s · ZiiroPay took %s', number_format((float) $record->fee, 2), $record->provider_fee === null ? '–' : number_format((float) $record->provider_fee, 2))),
                TextColumn::make('network')->label('To')
                    ->formatStateUsing(fn (string $state): string => UsdtNetworks::name($state))
                    ->description(fn (UsdtWithdrawal $record): string => $record->to_address),
                TextColumn::make('status')->badge()
                    ->formatStateUsing(fn (string $state): string => match ($state) {
                        UsdtWithdrawal::REVIEW => 'waiting',
                        UsdtWithdrawal::FAILED => 'paid back',
                        default => $state,
                    })
                    ->color(fn (string $state): string => match ($state) {
                        UsdtWithdrawal::COMPLETED => 'success',
                        UsdtWithdrawal::SUBMITTED, UsdtWithdrawal::SENDING => 'info',
                        UsdtWithdrawal::REVIEW => 'warning',
                        default => 'danger',
                    }),
                TextColumn::make('hold_reason')->label('Why it waits')->wrap()->limit(110),
                TextColumn::make('tx_hash')->label('Hash')->limit(16)->copyable()
                    ->url(fn (UsdtWithdrawal $record): ?string => $record->tx_hash ? UsdtNetworks::explorerUrl($record->network, $record->tx_hash) : null, shouldOpenInNewTab: true),
                TextColumn::make('provider_reference')->label('ZiiroPay ref')->copyable()->toggleable(isToggledHiddenByDefault: true),
                TextColumn::make('created_at')->label('Asked')->since(),
            ])
            ->filters([
                SelectFilter::make('status')
                    ->options([
                        UsdtWithdrawal::REVIEW => 'Waiting',
                        UsdtWithdrawal::SENDING => 'Being handed to ZiiroPay',
                        UsdtWithdrawal::SUBMITTED => 'Submitted',
                        UsdtWithdrawal::COMPLETED => 'Completed',
                        UsdtWithdrawal::FAILED => 'Paid back',
                    ])
                    ->default(UsdtWithdrawal::REVIEW),
            ])
            ->recordActions([
                Action::make('send')
                    ->label('Send now')
                    ->icon(Heroicon::OutlinedPaperAirplane)
                    ->color('success')
                    ->visible(fn (UsdtWithdrawal $record): bool => $record->status === UsdtWithdrawal::REVIEW)
                    ->requiresConfirmation()
                    ->modalDescription(fn (UsdtWithdrawal $record): string => sprintf(
                        'Asks ZiiroPay to send %s USDT on %s to %s from the customer’s sub-account. If ZiiroPay gave no clear answer before, check its dashboard first: this may send it twice.',
                        number_format((float) $record->amount, 2),
                        UsdtNetworks::label($record->network),
                        $record->to_address,
                    ))
                    ->action(function (UsdtWithdrawal $record): void {
                        try {
                            $sent = app(UsdtSendService::class)->approve($record);
                        } catch (RuntimeException $exception) {
                            Notification::make()->title($exception->getMessage())->danger()->send();

                            return;
                        }
                        AdminAudit::record('usdt.send', sprintf('Sent USDT send #%d (%s USDT)', $record->id, number_format((float) $record->amount, 2)), $record);
                        $sent->status === UsdtWithdrawal::REVIEW
                            ? Notification::make()->title('Still waiting')->body((string) $sent->hold_reason)->warning()->send()
                            : Notification::make()->title($sent->status === UsdtWithdrawal::FAILED ? 'ZiiroPay refused it: paid back' : 'Sent to ZiiroPay')->success()->send();
                    }),
                Action::make('complete')
                    ->label('Mark sent')
                    ->icon(Heroicon::OutlinedCheck)
                    ->color('gray')
                    ->visible(fn (UsdtWithdrawal $record): bool => $record->status === UsdtWithdrawal::SUBMITTED)
                    ->schema([
                        TextInput::make('hash')->label('Hash (from the ZiiroPay dashboard)')->maxLength(128),
                    ])
                    ->action(function (UsdtWithdrawal $record, array $data): void {
                        app(UsdtSendService::class)->complete($record, trim((string) ($data['hash'] ?? '')) ?: null);
                        AdminAudit::record('usdt.send.complete', sprintf('Marked USDT send #%d sent', $record->id), $record);
                        Notification::make()->title('Marked sent')->success()->send();
                    }),
                Action::make('payBack')
                    ->label('Pay back')
                    ->icon(Heroicon::OutlinedArrowUturnLeft)
                    ->color('danger')
                    ->visible(fn (UsdtWithdrawal $record): bool => in_array($record->status, [UsdtWithdrawal::REVIEW, UsdtWithdrawal::SUBMITTED, UsdtWithdrawal::SENDING], true))
                    ->modalDescription('Returns the amount and the fee to the customer’s USDT balance. Only when the ZiiroPay dashboard shows it was not sent (for one stuck being handed over, check for it by amount and address).')
                    ->schema([
                        Textarea::make('reason')->label('Why')->required()->maxLength(180),
                    ])
                    ->action(function (UsdtWithdrawal $record, array $data): void {
                        try {
                            app(UsdtSendService::class)->payBack($record, (string) $data['reason']);
                        } catch (RuntimeException $exception) {
                            Notification::make()->title($exception->getMessage())->danger()->send();

                            return;
                        }
                        AdminAudit::record('usdt.send.pay_back', sprintf('Paid back USDT send #%d', $record->id), $record, ['reason' => $data['reason']]);
                        Notification::make()->title('Paid back')->success()->send();
                    }),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListUsdtWithdrawals::route('/'),
        ];
    }
}
