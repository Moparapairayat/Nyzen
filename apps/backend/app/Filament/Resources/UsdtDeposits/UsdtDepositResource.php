<?php

namespace App\Filament\Resources\UsdtDeposits;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\UsdtDeposits\Pages\ListUsdtDeposits;
use App\Models\UsdtDeposit;
use App\Services\UsdtDepositService;
use App\Support\AdminAudit;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Forms\Components\Textarea;
use Filament\Notifications\Notification;
use Filament\Resources\Resource;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use RuntimeException;
use UnitEnum;

/** USDT deposits that wait for a person: too small, very large, off-chain or not found on chain. */
class UsdtDepositResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = UsdtDeposit::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedCurrencyDollar;

    protected static string|UnitEnum|null $navigationGroup = 'Needs attention';

    protected static ?string $navigationLabel = 'Add money (USDT)';

    protected static ?string $modelLabel = 'USDT deposit';

    protected static ?int $navigationSort = 1;

    protected static function ability(): string
    {
        return 'money.queues';
    }

    public static function getNavigationBadge(): ?string
    {
        $waiting = UsdtDeposit::query()->where('status', UsdtDeposit::HELD)->count();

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
                    ->description(fn (UsdtDeposit $record): string => (string) $record->user?->email)
                    ->searchable(),
                TextColumn::make('amount')->label('Amount')
                    ->formatStateUsing(fn ($state): string => number_format((float) $state, 2).' USDT'),
                TextColumn::make('status')->badge()
                    ->formatStateUsing(fn (string $state): string => $state === UsdtDeposit::HELD ? 'waiting' : $state)
                    ->color(fn (string $state): string => match ($state) {
                        UsdtDeposit::CREDITED => 'success',
                        UsdtDeposit::HELD => 'warning',
                        default => 'danger',
                    }),
                TextColumn::make('hold_reason')->label('Why it waits')->wrap()->limit(90),
                TextColumn::make('tx_hash')->label('Hash')->limit(16)->copyable()
                    ->url(fn (UsdtDeposit $record): ?string => str_starts_with(strtolower((string) $record->tx_hash), 'offchain')
                        ? null
                        : 'https://tronscan.org/#/transaction/'.$record->tx_hash, shouldOpenInNewTab: true),
                TextColumn::make('created_at')->label('Arrived')->since(),
            ])
            ->filters([
                SelectFilter::make('status')
                    ->options([UsdtDeposit::HELD => 'Waiting', UsdtDeposit::CREDITED => 'Credited', UsdtDeposit::REJECTED => 'Rejected'])
                    ->default(UsdtDeposit::HELD),
            ])
            ->recordActions([
                Action::make('approve')
                    ->label('Approve')
                    ->icon(Heroicon::OutlinedCheck)
                    ->color('success')
                    ->visible(fn (UsdtDeposit $record): bool => $record->status === UsdtDeposit::HELD)
                    ->requiresConfirmation()
                    ->modalDescription(fn (UsdtDeposit $record): string => sprintf(
                        'Credits %s USDT, less the deposit fee, to %s. Check the hash on Tronscan (or the ZiiroPay dashboard for an off-chain one) first.',
                        number_format((float) $record->amount, 2),
                        $record->user?->name ?? 'the customer',
                    ))
                    ->action(function (UsdtDeposit $record): void {
                        try {
                            app(UsdtDepositService::class)->approve($record);
                        } catch (RuntimeException $exception) {
                            Notification::make()->title($exception->getMessage())->danger()->send();

                            return;
                        }
                        AdminAudit::record('usdt.approve', sprintf('Approved USDT deposit #%d (%s USDT)', $record->id, number_format((float) $record->amount, 2)), $record);
                        Notification::make()->title('Deposit credited')->success()->send();
                    }),
                Action::make('reject')
                    ->label('Reject')
                    ->icon(Heroicon::OutlinedXMark)
                    ->color('danger')
                    ->visible(fn (UsdtDeposit $record): bool => $record->status === UsdtDeposit::HELD)
                    ->schema([
                        Textarea::make('reason')->label('Why')->required()->maxLength(180),
                    ])
                    ->action(function (UsdtDeposit $record, array $data): void {
                        try {
                            app(UsdtDepositService::class)->reject($record, (string) $data['reason']);
                        } catch (RuntimeException $exception) {
                            Notification::make()->title($exception->getMessage())->danger()->send();

                            return;
                        }
                        AdminAudit::record('usdt.reject', sprintf('Rejected USDT deposit #%d', $record->id), $record, ['reason' => $data['reason']]);
                        Notification::make()->title('Deposit rejected')->success()->send();
                    }),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListUsdtDeposits::route('/'),
        ];
    }
}
