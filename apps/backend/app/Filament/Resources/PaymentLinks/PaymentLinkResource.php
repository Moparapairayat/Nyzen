<?php

namespace App\Filament\Resources\PaymentLinks;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\Customers\CustomerResource;
use App\Filament\Resources\PaymentLinks\Pages\ListPaymentLinks;
use App\Models\PaymentLink;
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

/** Payment request links created by customers (nyzen.one/pay/{slug}). */
class PaymentLinkResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = PaymentLink::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedLink;

    protected static string|UnitEnum|null $navigationGroup = 'Customers';

    protected static ?string $navigationLabel = 'Payment links';

    protected static ?string $modelLabel = 'payment link';

    protected static ?string $slug = 'payment-links';

    protected static ?int $navigationSort = 4;

    protected static ?string $recordTitleAttribute = 'slug';

    protected static function ability(): string
    {
        return 'customers.view';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('id', 'desc')
            ->columns([
                TextColumn::make('created_at')->label('Created')->dateTime()->sortable(),
                TextColumn::make('slug')->label('Link Code')->searchable()->copyable(),
                TextColumn::make('user.name')->label('Created By')
                    ->url(fn (PaymentLink $link): ?string => $link->user_id ? CustomerResource::getUrl('view', ['record' => $link->user_id]) : null),
                TextColumn::make('amount')->label('Requested Amount')
                    ->state(fn (PaymentLink $link): string => $link->amount !== null ? number_format((float) $link->amount, 2).' '.$link->currency : 'Custom / Open')
                    ->color('primary'),
                TextColumn::make('note')->label('Title / Purpose')->limit(30)->placeholder('—'),
                TextColumn::make('payments_count')->counts('payments')->label('Paid Count')->badge()->color('success'),
                TextColumn::make('status')->badge()
                    ->state(fn (PaymentLink $link): string => $link->currentStatus())
                    ->color(fn (string $state): string => match ($state) {
                        PaymentLink::STATUS_ACTIVE => 'success',
                        PaymentLink::STATUS_PAID => 'info',
                        PaymentLink::STATUS_INACTIVE => 'danger',
                        PaymentLink::STATUS_EXPIRED => 'gray',
                        default => 'gray',
                    }),
                TextColumn::make('expires_at')->label('Expires')->dateTime()->placeholder('Never'),
            ])
            ->filters([
                SelectFilter::make('status')->options([
                    PaymentLink::STATUS_ACTIVE => 'Active',
                    PaymentLink::STATUS_PAID => 'Paid',
                    PaymentLink::STATUS_INACTIVE => 'Inactive / Suspended',
                    PaymentLink::STATUS_EXPIRED => 'Expired',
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
                    ->schema(fn (PaymentLink $link): array => [
                        Section::make()->columns(2)->schema([
                            TextEntry::make('slug')->label('Link Slug')->state($link->slug)->copyable(),
                            TextEntry::make('created_at')->state($link->created_at?->toDayDateTimeString()),
                            TextEntry::make('amount')->label('Amount')->state($link->amount ? number_format((float) $link->amount, 2).' '.$link->currency : 'Any amount'),
                            TextEntry::make('reusable')->label('Type')->state($link->reusable ? 'Reusable Multi-pay Link' : 'One-time Payment Link'),
                            TextEntry::make('note')->label('Description')->state($link->note ?? '—')->columnSpanFull(),
                            TextEntry::make('payments')->label('Payments Received')->state($link->payments()->count().' successful payment(s)'),
                            TextEntry::make('status')->label('Status')->state(strtoupper($link->currentStatus())),
                        ]),
                    ]),
                Action::make('deactivate')
                    ->label('Deactivate')
                    ->icon(Heroicon::OutlinedNoSymbol)
                    ->color('danger')
                    ->visible(fn (PaymentLink $link): bool => AdminAudit::may('customers.manage') && $link->status === PaymentLink::STATUS_ACTIVE)
                    ->requiresConfirmation()
                    ->modalDescription('Deactivating this link will immediately prevent anyone from paying through it.')
                    ->action(function (PaymentLink $link): void {
                        $link->update([
                            'status' => PaymentLink::STATUS_INACTIVE,
                            'deactivated_at' => now(),
                        ]);
                        AdminAudit::record('payment_link.deactivate', "Payment link {$link->slug} deactivated by admin", $link);
                        Notification::make()->title('Payment link deactivated')->success()->send();
                    }),
                Action::make('reactivate')
                    ->label('Reactivate')
                    ->icon(Heroicon::OutlinedCheckCircle)
                    ->color('success')
                    ->visible(fn (PaymentLink $link): bool => AdminAudit::may('customers.manage') && $link->status === PaymentLink::STATUS_INACTIVE)
                    ->requiresConfirmation()
                    ->action(function (PaymentLink $link): void {
                        $link->update([
                            'status' => PaymentLink::STATUS_ACTIVE,
                            'deactivated_at' => null,
                        ]);
                        AdminAudit::record('payment_link.reactivate', "Payment link {$link->slug} reactivated by admin", $link);
                        Notification::make()->title('Payment link reactivated')->success()->send();
                    }),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListPaymentLinks::route('/'),
        ];
    }
}

