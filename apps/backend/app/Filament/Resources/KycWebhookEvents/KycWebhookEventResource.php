<?php

namespace App\Filament\Resources\KycWebhookEvents;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\KycWebhookEvents\Pages\ListKycWebhookEvents;
use App\Models\KycWebhookEvent;
use App\Support\AdminAudit;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Infolists\Components\TextEntry;
use Filament\Resources\Resource;
use Filament\Schemas\Components\Section;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use UnitEnum;

/** Signed provider webhook events received by the KYC integration. */
class KycWebhookEventResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = KycWebhookEvent::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedSignal;

    protected static string|UnitEnum|null $navigationGroup = 'Needs attention';

    protected static ?string $modelLabel = 'KYC webhook event';

    protected static ?string $slug = 'kyc-webhook-events';

    protected static ?int $navigationSort = 6;

    public static function getNavigationLabel(): string
    {
        return __('admin.modules.kyc_webhooks');
    }

    protected static function ability(): string
    {
        return 'kyc.view';
    }

    public static function getNavigationBadge(): ?string
    {
        $count = KycWebhookEvent::query()->whereIn('status', ['received', 'failed'])->count();

        return $count > 0 ? (string) $count : null;
    }

    public static function getNavigationBadgeColor(): ?string
    {
        return 'warning';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('received_at', 'desc')
            ->columns([
                TextColumn::make('received_at')->label('Received')->dateTime()->sortable(),
                TextColumn::make('provider')->badge(),
                TextColumn::make('event_id')->label('Event ID')->limit(18)->copyable()->searchable(),
                TextColumn::make('session_id')->label('Session')->limit(18)->copyable()->searchable(),
                TextColumn::make('status')->badge()
                    ->color(fn (?string $state): string => match ((string) $state) {
                        'processed' => 'success',
                        'ignored' => 'gray',
                        'failed' => 'danger',
                        default => 'warning',
                    }),
                TextColumn::make('processed_at')->label('Processed')->since()->placeholder('Not processed'),
            ])
            ->filters([
                SelectFilter::make('provider')->options(fn (): array => KycWebhookEvent::query()->distinct()->orderBy('provider')->pluck('provider', 'provider')->all()),
                SelectFilter::make('status')->options([
                    'received' => 'Received',
                    'processed' => 'Processed',
                    'ignored' => 'Ignored',
                    'failed' => 'Failed',
                ]),
            ])
            ->recordActions([
                Action::make('details')
                    ->label('Details')
                    ->icon(Heroicon::OutlinedEye)
                    ->modalSubmitAction(false)
                    ->modalCancelActionLabel('Close')
                    ->schema(fn (KycWebhookEvent $event): array => [
                        Section::make()->columns(2)->schema([
                            TextEntry::make('provider')->state((string) $event->provider),
                            TextEntry::make('status')->state((string) $event->status),
                            TextEntry::make('event_id')->label('Event ID')->state((string) ($event->event_id ?: '-'))->copyable(),
                            TextEntry::make('session_id')->label('Session ID')->state((string) ($event->session_id ?: '-'))->copyable(),
                            TextEntry::make('event_hash')->state((string) $event->event_hash)->copyable()->columnSpanFull(),
                            TextEntry::make('payload')->label('Sanitized payload')
                                ->state(json_encode($event->payload ?? [], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE))
                                ->fontFamily('mono')->columnSpanFull(),
                        ]),
                    ])
                    ->after(function (KycWebhookEvent $event): void {
                        AdminAudit::record('kyc.webhook.view', 'Viewed KYC webhook event '.$event->event_id, $event, ['provider' => $event->provider]);
                    }),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListKycWebhookEvents::route('/'),
        ];
    }
}
