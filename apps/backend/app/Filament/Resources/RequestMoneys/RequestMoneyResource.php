<?php

namespace App\Filament\Resources\RequestMoneys;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\Customers\CustomerResource;
use App\Filament\Resources\RequestMoneys\Pages\ListRequestMoneys;
use App\Models\RequestMoney;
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

/** P2P money requests sent between users. */
class RequestMoneyResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = RequestMoney::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedHandRaised;

    protected static string|UnitEnum|null $navigationGroup = 'Customers';

    protected static ?string $navigationLabel = 'Request money';

    protected static ?string $modelLabel = 'request money';

    protected static ?string $slug = 'money-requests';

    protected static ?int $navigationSort = 5;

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
                TextColumn::make('requester.name')->label('Requested By')
                    ->url(fn (RequestMoney $req): ?string => $req->requester_id ? CustomerResource::getUrl('view', ['record' => $req->requester_id]) : null),
                TextColumn::make('recipient_name')->label('Requested From')
                    ->state(fn (RequestMoney $req): string => $req->recipient?->name ?? (string) $req->recipient_identifier),
                TextColumn::make('amount')->label('Amount')
                    ->state(fn (RequestMoney $req): string => number_format((float) $req->amount, 2).' '.$req->currency)
                    ->color('primary'),
                TextColumn::make('status')->badge()
                    ->color(fn (?string $state): string => match (strtolower((string) $state)) {
                        'completed', 'accepted' => 'success',
                        'pending' => 'warning',
                        'declined', 'rejected' => 'danger',
                        'cancelled', 'expired' => 'gray',
                        default => 'gray',
                    }),
                TextColumn::make('note')->label('Note')->limit(25)->placeholder('—'),
            ])
            ->filters([
                SelectFilter::make('status')->options([
                    'pending' => 'Pending',
                    'completed' => 'Completed',
                    'declined' => 'Declined',
                    'cancelled' => 'Cancelled',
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
                    ->schema(fn (RequestMoney $req): array => [
                        Section::make()->columns(2)->schema([
                            TextEntry::make('reference')->label('Reference')->state($req->reference)->copyable(),
                            TextEntry::make('when')->state($req->created_at?->toDayDateTimeString()),
                            TextEntry::make('requester')->label('Requested By')->state($req->requester?->name ?? '—'),
                            TextEntry::make('recipient')->label('Recipient')->state($req->recipient?->name ?? $req->recipient_identifier),
                            TextEntry::make('amount')->label('Amount')->state(number_format((float) $req->amount, 2).' '.$req->currency),
                            TextEntry::make('status')->label('Status')->state(strtoupper($req->status)),
                            TextEntry::make('note')->label('Note / Message')->state($req->note ?? '—')->columnSpanFull(),
                            TextEntry::make('responded_at')->label('Responded At')->state($req->responded_at?->toDayDateTimeString() ?? 'Pending response'),
                            TextEntry::make('completed_at')->label('Completed At')->state($req->completed_at?->toDayDateTimeString() ?? '—'),
                        ]),
                    ]),
                Action::make('cancel')
                    ->label('Cancel request')
                    ->icon(Heroicon::OutlinedXMark)
                    ->color('danger')
                    ->visible(fn (RequestMoney $req): bool => AdminAudit::may('customers.manage') && $req->status === 'pending')
                    ->requiresConfirmation()
                    ->modalDescription('Cancel this pending money request so the recipient is no longer prompted to pay.')
                    ->action(function (RequestMoney $req): void {
                        $req->update([
                            'status' => 'cancelled',
                            'responded_at' => now(),
                        ]);
                        AdminAudit::record('request_money.cancel', "Cancelled money request {$req->reference} by admin", $req);
                        Notification::make()->title('Money request cancelled')->success()->send();
                    }),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListRequestMoneys::route('/'),
        ];
    }
}

