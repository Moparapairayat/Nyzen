<?php

namespace App\Filament\Resources\AirtimeTopups;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\AirtimeTopups\Pages\ListAirtimeTopups;
use App\Filament\Resources\Customers\CustomerResource;
use App\Models\AirtimeTopup;
use App\Models\User;
use App\Services\WalletFlowService;
use App\Support\AdminAudit;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Forms\Components\DatePicker;
use Filament\Infolists\Components\TextEntry;
use Filament\Notifications\Notification;
use Filament\Resources\Resource;
use Filament\Schemas\Components\Section;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\Filter;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;
use UnitEnum;

/** Mobile airtime top-ups across supported telecom operators. */
class AirtimeTopupResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = AirtimeTopup::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedDevicePhoneMobile;

    protected static string|UnitEnum|null $navigationGroup = 'Customers';

    protected static ?string $navigationLabel = 'Airtime';

    protected static ?string $modelLabel = 'airtime';

    protected static ?string $slug = 'airtime-topups';

    protected static ?int $navigationSort = 6;

    protected static ?string $recordTitleAttribute = 'reference';

    protected static function ability(): string
    {
        return 'customers.view';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('id', 'desc')
            ->columns([
                TextColumn::make('created_at')->label('When')->dateTime()->sortable(),
                TextColumn::make('reference')->label('Reference')->searchable()->copyable(),
                TextColumn::make('user.name')->label('Customer')
                    ->url(fn (AirtimeTopup $topup): ?string => $topup->user_id ? CustomerResource::getUrl('view', ['record' => $topup->user_id]) : null),
                TextColumn::make('recipient_mobile')->label('Mobile Number')->searchable()->copyable(),
                TextColumn::make('operator_name')->label('Telecom Operator')->badge()->color('gray'),
                TextColumn::make('source_amount')->label('Debited')
                    ->state(fn (AirtimeTopup $topup): string => number_format((float) $topup->source_amount, 2).' '.$topup->source_currency),
                TextColumn::make('delivered_amount')->label('Airtime Received')
                    ->state(fn (AirtimeTopup $topup): string => number_format((float) $topup->delivered_amount, 2).' '.($topup->delivered_currency ?? 'BDT'))
                    ->color('success'),
                TextColumn::make('status')->badge()
                    ->color(fn (?string $state): string => match (strtolower((string) $state)) {
                        'success', 'completed' => 'success',
                        'pending', 'processing', 'in_progress' => 'warning',
                        'failed', 'rejected', 'refunded' => 'danger',
                        default => 'gray',
                    }),
            ])
            ->filters([
                SelectFilter::make('status')->options([
                    'completed' => 'Completed',
                    'pending' => 'Pending',
                    'failed' => 'Failed',
                ]),
                Filter::make('when')->schema([
                    DatePicker::make('from'),
                    DatePicker::make('until'),
                ])->query(fn (Builder $query, array $data): Builder => $query
                    ->when($data['from'] ?? null, fn (Builder $q, $date) => $q->whereDate('created_at', '>=', $date))
                    ->when($data['until'] ?? null, fn (Builder $q, $date) => $q->whereDate('created_at', '<=', $date))),
            ])
            ->recordActions([
                Action::make('details')
                    ->label('Details')
                    ->icon(Heroicon::OutlinedEye)
                    ->modalSubmitAction(false)
                    ->modalCancelActionLabel('Close')
                    ->schema(fn (AirtimeTopup $topup): array => [
                        Section::make()->columns(2)->schema([
                            TextEntry::make('reference')->label('Reference')->state($topup->reference)->copyable(),
                            TextEntry::make('when')->state($topup->created_at?->toDayDateTimeString()),
                            TextEntry::make('recipient_mobile')->label('Mobile')->state($topup->recipient_mobile),
                            TextEntry::make('operator')->label('Operator')->state($topup->operator_name ?? 'Standard Top-up'),
                            TextEntry::make('debited')->label('Customer Debit')->state(number_format((float) $topup->source_total_debit, 2).' '.$topup->source_currency),
                            TextEntry::make('delivered')->label('Delivered')->state($topup->delivered_amount !== null
                                ? number_format((float) $topup->delivered_amount, 2).' '.$topup->delivered_currency
                                : '—'),
                            TextEntry::make('provider_ref')->label('Provider Reference')->state($topup->provider_reference ?? '—'),
                            TextEntry::make('status')->label('Status')->state(strtoupper($topup->status)),
                        ]),
                    ]),
                Action::make('markCompleted')
                    ->label('Mark Delivered')
                    ->icon(Heroicon::OutlinedCheckCircle)
                    ->color('success')
                    ->visible(fn (AirtimeTopup $topup): bool => AdminAudit::may('money.queues') && in_array($topup->status, ['pending', 'processing', 'failed'], true))
                    ->requiresConfirmation()
                    ->modalDescription('Confirm that this mobile airtime was successfully delivered to the recipient by the telecom operator.')
                    ->action(function (AirtimeTopup $topup): void {
                        $topup->update(['status' => 'completed']);
                        AdminAudit::record('airtime.complete', "Airtime top-up {$topup->reference} manually marked completed", $topup);
                        Notification::make()->title('Airtime marked completed')->success()->send();
                    }),
                Action::make('cancelAndRefund')
                    ->label('Refund to wallet')
                    ->icon(Heroicon::OutlinedArrowUturnLeft)
                    ->color('danger')
                    ->visible(fn (AirtimeTopup $topup): bool => AdminAudit::may('money.queues') && in_array($topup->status, ['pending', 'processing', 'failed'], true))
                    ->requiresConfirmation()
                    ->modalDescription(fn (AirtimeTopup $topup): string => sprintf('Refund %.2f %s back to customer wallet and mark this top-up as refunded.', (float) $topup->source_total_debit, $topup->source_currency))
                    ->action(function (AirtimeTopup $topup): void {
                        $user = $topup->user;
                        $debit = (float) $topup->source_total_debit;
                        $currency = (string) $topup->source_currency;

                        if ($user instanceof User && $debit > 0) {
                            $walletFlow = app(WalletFlowService::class);
                            $wallet = $topup->wallet ?: $walletFlow->walletFor($user, $currency);

                            $walletFlow->record(
                                user: $user,
                                wallet: $wallet,
                                type: 'airtime',
                                direction: 'credit',
                                amount: $debit,
                                fee: 0.00,
                                walletDelta: $debit,
                                description: 'Airtime recharge refunded: '.$topup->reference,
                                meta: [
                                    'reversal_for' => $topup->reference,
                                    'operator' => $topup->operator_name,
                                    'recipient_mobile' => $topup->recipient_mobile,
                                ],
                                status: 'success',
                                idempotencyKey: 'refund:airtime:'.$topup->reference,
                            );
                        }

                        $topup->update(['status' => 'refunded']);
                        AdminAudit::record('airtime.refund', "Airtime {$topup->reference} cancelled and refunded to wallet", $topup);
                        Notification::make()->title('Airtime refunded to customer wallet')->success()->send();
                    }),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListAirtimeTopups::route('/'),
        ];
    }
}
