<?php

namespace App\Filament\Resources\ReconciliationIssues;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\ReconciliationIssues\Pages\ListReconciliationIssues;
use App\Models\ReconciliationIssue;
use App\Support\AdminAudit;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Forms\Components\Textarea;
use Filament\Infolists\Components\TextEntry;
use Filament\Notifications\Notification;
use Filament\Resources\Resource;
use Filament\Schemas\Components\Section;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use UnitEnum;

/** Discrepancies between internal ledger and upstream payment gateways (ZiiroPay, StroWallet, MFS). */
class ReconciliationIssueResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = ReconciliationIssue::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedExclamationCircle;

    protected static string|UnitEnum|null $navigationGroup = 'Needs attention';

    protected static ?string $navigationLabel = 'Reconciliation issues';

    protected static ?string $modelLabel = 'reconciliation issue';

    protected static ?string $slug = 'reconciliation-issues';

    protected static ?int $navigationSort = 11;

    protected static ?string $recordTitleAttribute = 'issue_key';

    protected static function ability(): string
    {
        return 'money.queues';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('id', 'desc')
            ->columns([
                TextColumn::make('first_seen_at')->label('Detected')->dateTime()->sortable(),
                TextColumn::make('domain_type')->label('Partner / Domain')->badge()->color('gray'),
                TextColumn::make('issue_code')->label('Issue Code')->searchable()->badge()->color('warning'),
                TextColumn::make('severity')->badge()
                    ->color(fn (string $state): string => match (strtolower($state)) {
                        'critical', 'high' => 'danger',
                        'medium' => 'warning',
                        'low' => 'info',
                        default => 'gray',
                    }),
                TextColumn::make('reference')->label('Ref / Op ID')->searchable()->copyable()->placeholder('—'),
                TextColumn::make('message')->label('Discrepancy Message')->limit(35),
                TextColumn::make('resolved_at')->label('Status')
                    ->state(fn (ReconciliationIssue $iss): string => $iss->resolved_at !== null ? 'RESOLVED' : 'OPEN')
                    ->badge()
                    ->color(fn (string $state): string => $state === 'RESOLVED' ? 'success' : 'danger'),
            ])
            ->filters([
                SelectFilter::make('domain_type')->options(fn (): array => ReconciliationIssue::query()->distinct()->pluck('domain_type', 'domain_type')->all()),
                SelectFilter::make('severity')->options([
                    'high' => 'High',
                    'medium' => 'Medium',
                    'low' => 'Low',
                ]),
            ])
            ->recordActions([
                Action::make('details')
                    ->label('Details')
                    ->icon(Heroicon::OutlinedEye)
                    ->modalSubmitAction(false)
                    ->modalCancelActionLabel('Close')
                    ->schema(fn (ReconciliationIssue $iss): array => [
                        Section::make()->columns(2)->schema([
                            TextEntry::make('issue_key')->state($iss->issue_key)->copyable(),
                            TextEntry::make('first_seen_at')->state($iss->first_seen_at?->toDayDateTimeString()),
                            TextEntry::make('domain_type')->state(strtoupper($iss->domain_type)),
                            TextEntry::make('issue_code')->state($iss->issue_code),
                            TextEntry::make('severity')->state(strtoupper($iss->severity)),
                            TextEntry::make('reference')->state($iss->reference ?? '—'),
                            TextEntry::make('message')->state($iss->message)->columnSpanFull(),
                            TextEntry::make('payload')->label('Discrepancy Payload')->columnSpanFull()
                                ->state(json_encode($iss->payload ?? [], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES))
                                ->fontFamily('mono'),
                            TextEntry::make('resolved_at')->label('Resolution')->columnSpanFull()
                                ->state($iss->resolved_at ? 'Resolved at '.$iss->resolved_at->toDayDateTimeString().' with note: '.($iss->resolution_note ?? '—') : 'Action pending by operations staff'),
                        ]),
                    ]),
                Action::make('resolve')
                    ->label('Mark Resolved')
                    ->icon(Heroicon::OutlinedCheckBadge)
                    ->color('success')
                    ->visible(fn (ReconciliationIssue $iss): bool => $iss->resolved_at === null)
                    ->form([
                        Textarea::make('resolution_note')
                            ->label('Investigation & Resolution Note')
                            ->required()
                            ->placeholder('Describe what action was taken (e.g. manual credit, refund, provider balance sync)...'),
                    ])
                    ->action(function (ReconciliationIssue $iss, array $data): void {
                        $iss->update([
                            'resolved_at' => now(),
                            'resolution_note' => $data['resolution_note'],
                        ]);
                        AdminAudit::record('reconciliation.resolve', "Reconciliation issue {$iss->issue_key} resolved", $iss, $data);
                        Notification::make()->title('Issue marked resolved')->success()->send();
                    }),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListReconciliationIssues::route('/'),
        ];
    }
}

