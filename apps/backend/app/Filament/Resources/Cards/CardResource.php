<?php

namespace App\Filament\Resources\Cards;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\Cards\Pages\ListCards;
use App\Filament\Resources\Customers\CustomerResource;
use App\Models\VirtualCard;
use App\Services\StrowalletVirtualCardService;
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

/**
 * Every customer card. Operations can freeze one at the card partner straight away (a stolen
 * phone, a fraud report); unfreezing is the customer's, from the app.
 */
class CardResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = VirtualCard::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedCreditCard;

    protected static string|UnitEnum|null $navigationGroup = 'Customers';

    protected static ?string $navigationLabel = 'Cards';

    protected static ?string $modelLabel = 'card';

    protected static ?string $slug = 'cards';

    protected static ?int $navigationSort = 3;

    protected static ?string $recordTitleAttribute = 'name';

    public static function getGloballySearchableAttributes(): array
    {
        return ['name', 'holder_name', 'last4'];
    }

    public static function getGlobalSearchResultDetails(\Illuminate\Database\Eloquent\Model $record): array
    {
        /** @var VirtualCard $record */
        return [
            'Cardholder' => $record->holder_name,
            'Last 4' => '•••• '.$record->last4,
            'Status' => strtoupper((string) $record->status),
            'Balance' => number_format((float) $record->balance, 2).' '.$record->currency,
        ];
    }

    protected static function ability(): string
    {
        return 'customers.view';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('id', 'desc')
            ->columns([
                TextColumn::make('holder_name')->label('Name on card')->searchable()
                    ->description(fn (VirtualCard $card): string => '•••• '.(string) ($card->last4 ?: '----')),
                TextColumn::make('user.email')->label('Customer')->searchable()
                    ->url(fn (VirtualCard $card): ?string => $card->user_id ? CustomerResource::getUrl('view', ['record' => $card->user_id]) : null),
                TextColumn::make('kind')->state(fn (VirtualCard $card): string => $card->kind === 'one_time' ? 'One-time' : 'Reloadable')->badge()->color('gray'),
                TextColumn::make('brand')->label('Network')->state(fn (VirtualCard $card): string => ucfirst((string) data_get($card->meta, 'brand', 'visa'))),
                TextColumn::make('balance')->state(fn (VirtualCard $card): string => number_format((float) $card->balance, 2).' '.$card->currency),
                TextColumn::make('status')->badge()
                    ->color(fn (?string $state): string => match ((string) $state) {
                        'active' => 'success',
                        'frozen' => 'info',
                        'pending', 'processing' => 'warning',
                        default => 'danger',
                    }),
                TextColumn::make('provider_card_id')->label('ZiiroPay card')->copyable()->toggleable(isToggledHiddenByDefault: true),
                TextColumn::make('created_at')->label('Made')->since(),
            ])
            ->filters([
                SelectFilter::make('status')->options(['active' => 'Active', 'frozen' => 'Frozen', 'pending' => 'Being made', 'canceled' => 'Closed', 'failed' => 'Failed']),
                SelectFilter::make('kind')->options(['reloadable' => 'Reloadable', 'one_time' => 'One-time']),
            ])
            ->recordActions([
                Action::make('freeze')
                    ->label('Freeze')
                    ->icon(Heroicon::OutlinedLockClosed)
                    ->color('danger')
                    ->visible(fn (VirtualCard $card): bool => AdminAudit::may('customers.manage') && $card->status === 'active')
                    ->modalDescription('Stops every payment on the card at the card partner now. The customer can unfreeze it in the app.')
                    ->schema([Textarea::make('reason')->label('Why')->required()->maxLength(255)])
                    ->action(function (VirtualCard $card, array $data): void {
                        try {
                            app(StrowalletVirtualCardService::class)->setFreezeStatus((string) $card->provider_card_id, true);
                        } catch (RuntimeException $exception) {
                            Notification::make()->title('The card partner didn’t freeze it: '.$exception->getMessage())->danger()->send();

                            return;
                        }
                        $card->update([
                            'status' => 'frozen',
                            'controls' => array_merge((array) $card->controls, ['freeze_card' => true]),
                            'meta' => array_merge((array) $card->meta, ['frozen_by_team_at' => now()->toIso8601String(), 'frozen_by_team_reason' => $data['reason']]),
                        ]);
                        AdminAudit::record('card.freeze', 'Froze card •••• '.$card->last4.' of customer #'.$card->user_id, $card, ['reason' => $data['reason']]);
                        Notification::make()->title('Card frozen')->success()->send();
                    }),
                Action::make('unfreeze')
                    ->label('Unfreeze')
                    ->icon(Heroicon::OutlinedLockOpen)
                    ->color('success')
                    ->visible(fn (VirtualCard $card): bool => AdminAudit::may('customers.manage') && $card->status === 'frozen')
                    ->requiresConfirmation()
                    ->modalDescription('Unfreezes the card at the card partner so the customer can resume spending.')
                    ->action(function (VirtualCard $card): void {
                        try {
                            app(StrowalletVirtualCardService::class)->setFreezeStatus((string) $card->provider_card_id, false);
                        } catch (RuntimeException $exception) {
                            Notification::make()->title('The card partner didn’t unfreeze it: '.$exception->getMessage())->danger()->send();

                            return;
                        }
                        $card->update([
                            'status' => 'active',
                            'controls' => array_merge((array) $card->controls, ['freeze_card' => false]),
                            'meta' => array_merge((array) $card->meta, ['unfrozen_by_team_at' => now()->toIso8601String()]),
                        ]);
                        AdminAudit::record('card.unfreeze', 'Unfroze card •••• '.$card->last4.' of customer #'.$card->user_id, $card);
                        Notification::make()->title('Card unfrozen')->success()->send();
                    }),
                Action::make('terminate')
                    ->label('Close card')
                    ->icon(Heroicon::OutlinedXCircle)
                    ->color('danger')
                    ->visible(fn (VirtualCard $card): bool => AdminAudit::may('customers.manage') && in_array($card->status, ['active', 'frozen'], true))
                    ->requiresConfirmation()
                    ->modalDescription('Permanently terminates this card at the provider. This action cannot be undone.')
                    ->schema([Textarea::make('reason')->label('Reason for closing')->required()->maxLength(255)])
                    ->action(function (VirtualCard $card, array $data): void {
                        try {
                            app(StrowalletVirtualCardService::class)->terminateCard((string) $card->provider_card_id);
                        } catch (RuntimeException $exception) {
                            Notification::make()->title('Card termination failed at partner: '.$exception->getMessage())->danger()->send();

                            return;
                        }
                        $card->update([
                            'status' => 'canceled',
                            'meta' => array_merge((array) $card->meta, ['terminated_by_team_at' => now()->toIso8601String(), 'terminated_reason' => $data['reason']]),
                        ]);
                        AdminAudit::record('card.terminate', 'Terminated card •••• '.$card->last4.' of customer #'.$card->user_id, $card, ['reason' => $data['reason']]);
                        Notification::make()->title('Card permanently closed')->success()->send();
                    }),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListCards::route('/'),
        ];
    }
}
