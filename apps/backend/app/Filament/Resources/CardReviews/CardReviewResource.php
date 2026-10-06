<?php

namespace App\Filament\Resources\CardReviews;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\CardReviews\Pages\ListCardReviews;
use App\Http\Controllers\Api\VirtualCardController;
use App\Models\VirtualCardTransaction;
use App\Support\AdminAudit;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Forms\Components\TextInput;
use Filament\Notifications\Notification;
use Filament\Resources\Resource;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;
use RuntimeException;
use UnitEnum;

/**
 * Card top-ups and withdrawals the card partner never confirmed: someone checks the ZiiroPay
 * dashboard and says whether each happened. Same as `php artisan cards:review`.
 */
class CardReviewResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = VirtualCardTransaction::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedCreditCard;

    protected static string|UnitEnum|null $navigationGroup = 'Needs attention';

    protected static ?string $navigationLabel = 'Card approvals';

    protected static ?string $modelLabel = 'card top-up or withdrawal';

    protected static ?string $slug = 'card-checks';

    protected static ?int $navigationSort = 2;

    protected static function ability(): string
    {
        return 'money.queues';
    }

    public static function getEloquentQuery(): Builder
    {
        return parent::getEloquentQuery()
            ->whereIn('type', ['top_up', 'withdraw'])
            ->whereIn('status', ['review', 'pending'])
            ->whereNull('meta->provider_row');
    }

    public static function getNavigationBadge(): ?string
    {
        $waiting = static::getEloquentQuery()->where('status', 'review')->count();

        return $waiting > 0 ? (string) $waiting : null;
    }

    public static function getNavigationBadgeColor(): ?string
    {
        return 'danger';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('id')
            ->columns([
                TextColumn::make('id')->label('#'),
                TextColumn::make('user.name')->label('Customer')->description(fn (VirtualCardTransaction $record): string => (string) $record->user?->email),
                TextColumn::make('card.provider_card_id')->label('ZiiroPay card')->copyable(),
                TextColumn::make('type')->label('What')->formatStateUsing(fn (string $state): string => $state === 'top_up' ? 'Top-up' : 'Withdrawal'),
                TextColumn::make('amount')->formatStateUsing(fn ($state, VirtualCardTransaction $record): string => number_format((float) $state, 2).' '.$record->currency),
                TextColumn::make('status')->label('State')->badge()
                    ->formatStateUsing(fn (string $state): string => $state === 'review' ? 'needs a person' : 'still being checked')
                    ->color(fn (string $state): string => $state === 'review' ? 'danger' : 'gray'),
                TextColumn::make('created_at')->label('Asked')->dateTime()->description(fn (VirtualCardTransaction $record): string => (string) $record->created_at?->diffForHumans()),
            ])
            ->recordActions([
                Action::make('done')
                    ->label('It happened')
                    ->icon(Heroicon::OutlinedCheck)
                    ->color('success')
                    ->schema(fn (VirtualCardTransaction $record): array => array_values(array_filter([
                        $record->type === 'withdraw'
                            ? TextInput::make('credited')->label('What reached the wallet (USD)')->numeric()->minValue(0.01)->maxValue((float) $record->amount)->default((float) $record->amount)->required()
                            : null,
                        TextInput::make('reference')->label('ZiiroPay reference (if shown)')->maxLength(120),
                    ])))
                    ->modalDescription(fn (VirtualCardTransaction $record): string => $record->type === 'top_up'
                        ? 'The card was loaded: it is counted on the card. Nothing is refunded.'
                        : 'The money left the card: the wallet is paid what reached it.')
                    ->action(function (VirtualCardTransaction $record, array $data): void {
                        self::resolve($record, true, isset($data['credited']) ? (float) $data['credited'] : null, (string) ($data['reference'] ?? ''));
                    }),
                Action::make('failed')
                    ->label('It did not')
                    ->icon(Heroicon::OutlinedXMark)
                    ->color('danger')
                    ->requiresConfirmation()
                    ->modalDescription(fn (VirtualCardTransaction $record): string => $record->type === 'top_up'
                        ? 'The card was never loaded: the amount and fee go back to the wallet.'
                        : 'Nothing left the card: nothing is paid.')
                    ->action(fn (VirtualCardTransaction $record) => self::resolve($record, false)),
            ]);
    }

    private static function resolve(VirtualCardTransaction $record, bool $happened, ?float $credited = null, string $reference = ''): void
    {
        try {
            $updated = app(VirtualCardController::class)->resolveHeld($record, $happened, $credited, trim($reference));
        } catch (RuntimeException $exception) {
            Notification::make()->title($exception->getMessage())->danger()->send();

            return;
        }
        AdminAudit::record('card.review', sprintf('Card %s #%d marked %s', $record->type, $record->id, $updated->status), $record, array_filter([
            'happened' => $happened, 'credited' => $credited, 'reference' => $reference ?: null,
        ], fn ($value) => $value !== null));
        Notification::make()->title('Card '.($record->type === 'top_up' ? 'top-up' : 'withdrawal').' is now '.$updated->status)->success()->send();
    }

    public static function getPages(): array
    {
        return [
            'index' => ListCardReviews::route('/'),
        ];
    }
}
