<?php

namespace App\Filament\Resources\Payouts;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\Payouts\Pages\ListPayouts;
use App\Models\Transaction;
use App\Services\ManualPayoutService;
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
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use UnitEnum;

/**
 * Bank transfers, bills and education fees paid by hand: start one, mark it paid with the bank's,
 * biller's or school's reference, or fail it (everything is refunded). Same as `payouts:set-status`.
 */
class PayoutResource extends Resource
{
    use GuardedByAbility;

    protected static bool $shouldRegisterNavigation = false;

    protected static ?string $model = Transaction::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedBuildingLibrary;

    protected static string|UnitEnum|null $navigationGroup = 'Needs attention';

    protected static ?string $navigationLabel = 'Bank, bill & school payouts';

    protected static ?string $modelLabel = 'payout';

    protected static ?string $slug = 'payouts';

    protected static ?int $navigationSort = 4;

    private const OPEN = ['pending', 'pending_review', 'processing'];

    protected static function ability(): string
    {
        return 'money.queues';
    }

    public static function getEloquentQuery(): Builder
    {
        return parent::getEloquentQuery()
            ->whereIn('type', array_keys(ManualPayoutService::TYPES))
            ->where('direction', 'debit');
    }

    public static function getNavigationBadge(): ?string
    {
        $waiting = static::getEloquentQuery()->whereIn('status', self::OPEN)->count();

        return $waiting > 0 ? (string) $waiting : null;
    }

    public static function getNavigationBadgeColor(): ?string
    {
        return 'warning';
    }

    /** @return array<string, mixed> */
    private static function meta(Transaction $tx): array
    {
        $meta = $tx->getAttribute('meta');

        return is_array($meta) ? $meta : [];
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('id')
            ->columns([
                TextColumn::make('tx_ref')->label('Reference')->copyable()->searchable(),
                TextColumn::make('type')->label('What')->formatStateUsing(fn (string $state): string => ManualPayoutService::TYPES[$state] ?? $state),
                TextColumn::make('pay_to')->label('Pay to')
                    ->state(function (Transaction $tx): string {
                        $meta = self::meta($tx);

                        return (string) ($meta['biller'] ?? $meta['institution'] ?? $meta['institution_name'] ?? $meta['bank_name'] ?? data_get($meta, 'counterparty.name') ?? '-');
                    })
                    ->description(function (Transaction $tx): string {
                        $meta = self::meta($tx);

                        return (string) ($meta['account_name'] ?? '');
                    }),
                TextColumn::make('account')->label('Account')->copyable()
                    ->state(function (Transaction $tx): string {
                        $meta = self::meta($tx);

                        return (string) ($meta['account_number'] ?? $meta['student_id'] ?? data_get($meta, 'beneficiary.account_number_masked') ?? '-');
                    })
                    ->description(function (Transaction $tx): string {
                        $meta = self::meta($tx);

                        return trim(implode(' · ', array_filter([
                            ! empty($meta['routing_number']) ? 'Routing '.$meta['routing_number'] : null,
                            ! empty($meta['swift_code']) ? 'SWIFT '.$meta['swift_code'] : null,
                        ])));
                    }),
                TextColumn::make('payout')->label('Pay')
                    ->state(function (Transaction $tx): string {
                        $meta = self::meta($tx);

                        return isset($meta['payout_amount'])
                            ? number_format((float) $meta['payout_amount'], 2).' '.($meta['payout_currency'] ?? '')
                            : number_format(abs((float) $tx->amount), 2).' '.$tx->currency;
                    }),
                TextColumn::make('status')->badge()
                    ->color(fn (string $state): string => match ($state) {
                        'completed' => 'success',
                        'processing' => 'info',
                        'failed', 'refunded', 'reversed' => 'danger',
                        default => 'warning',
                    }),
                TextColumn::make('user.name')->label('Customer')->toggleable(isToggledHiddenByDefault: true),
                TextColumn::make('created_at')->label('Asked')->since(),
            ])
            ->filters([
                SelectFilter::make('state')->label('State')
                    ->options(['open' => 'Waiting or paying', 'completed' => 'Paid', 'failed' => 'Failed'])
                    ->default('open')
                    ->query(fn ($query, array $data) => match ($data['value'] ?? null) {
                        'open' => $query->whereIn('status', self::OPEN),
                        'completed' => $query->where('status', 'completed'),
                        'failed' => $query->whereIn('status', ['failed', 'refunded', 'reversed']),
                        default => $query,
                    }),
                SelectFilter::make('type')->label('What')->options(ManualPayoutService::TYPES),
            ])
            ->recordActions([
                Action::make('start')
                    ->label('I’m paying it')
                    ->icon(Heroicon::OutlinedPaperAirplane)
                    ->color('info')
                    ->visible(fn (Transaction $tx): bool => in_array($tx->status, ['pending', 'pending_review'], true))
                    ->requiresConfirmation()
                    ->action(fn (Transaction $tx) => self::move($tx, 'processing')),
                Action::make('complete')
                    ->label('It was paid')
                    ->icon(Heroicon::OutlinedCheck)
                    ->color('success')
                    ->visible(fn (Transaction $tx): bool => in_array($tx->status, self::OPEN, true))
                    ->schema([
                        TextInput::make('provider_ref')->label('Their reference (bank, biller or school)')->required()->maxLength(120),
                    ])
                    ->action(fn (Transaction $tx, array $data) => self::move($tx, 'completed', providerRef: (string) $data['provider_ref'])),
                Action::make('fail')
                    ->label('Can’t pay')
                    ->icon(Heroicon::OutlinedXMark)
                    ->color('danger')
                    ->visible(fn (Transaction $tx): bool => in_array($tx->status, self::OPEN, true))
                    ->modalDescription('The customer gets everything back, fee included.')
                    ->schema([
                        Textarea::make('note')->label('Why (shown to the customer)')->required()->maxLength(180),
                    ])
                    ->action(fn (Transaction $tx, array $data) => self::move($tx, 'failed', note: (string) $data['note'])),
            ]);
    }

    private static function move(Transaction $tx, string $status, ?string $note = null, ?string $providerRef = null): void
    {
        try {
            $updated = app(ManualPayoutService::class)->setStatus($tx, $status, $providerRef, $note);
        } catch (ValidationException $exception) {
            Notification::make()->title((string) (collect($exception->errors())->flatten()->first() ?? $exception->getMessage()))->danger()->send();

            return;
        } catch (RuntimeException $exception) {
            Notification::make()->title($exception->getMessage())->danger()->send();

            return;
        }
        AdminAudit::record('payout.'.$status, sprintf('%s %s marked %s', ManualPayoutService::TYPES[$tx->type] ?? 'Payout', $tx->tx_ref, $status), $tx, array_filter([
            'provider_ref' => $providerRef, 'note' => $note,
        ]));
        Notification::make()->title('Payout is now '.strtolower((string) $updated->status))->success()->send();
    }

    public static function getPages(): array
    {
        return [
            'index' => ListPayouts::route('/'),
        ];
    }
}
