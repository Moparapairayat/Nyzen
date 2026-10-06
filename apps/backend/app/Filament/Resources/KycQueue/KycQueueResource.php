<?php

namespace App\Filament\Resources\KycQueue;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\Customers\CustomerResource;
use App\Filament\Resources\KycQueue\Pages\ListKycQueue;
use App\Models\KycSubmission;
use App\Support\AdminAudit;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Notifications\Notification;
use Filament\Resources\Resource;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use Illuminate\Support\Facades\Artisan;
use UnitEnum;

/**
 * Identity checks Didit hasn't decided on its own: in review, or escalated by our risk rules. The
 * decision is made in the Didit console (it keeps the documents and the audit trail) and arrives
 * here by itself; this queue shows what waits, why, and can ask Didit for the latest now.
 */
class KycQueueResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = KycSubmission::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedIdentification;

    protected static string|UnitEnum|null $navigationGroup = 'Needs attention';

    protected static ?string $navigationLabel = 'Identity verification (KYC)';

    protected static ?string $modelLabel = 'identity check';

    protected static ?string $slug = 'identity-checks';

    protected static ?int $navigationSort = 5;

    private const WAITING = ['in_review', 'escalated'];

    protected static function ability(): string
    {
        return 'kyc.view';
    }

    public static function getNavigationBadge(): ?string
    {
        $waiting = KycSubmission::query()->whereIn('status', self::WAITING)->count();

        return $waiting > 0 ? (string) $waiting : null;
    }

    public static function getNavigationBadgeColor(): ?string
    {
        return 'warning';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('id')
            ->description('Decide in the Didit console; the decision reaches the app and this list by itself.')
            ->columns([
                TextColumn::make('user.name')->label('Customer')
                    ->description(fn (KycSubmission $kyc): string => (string) $kyc->user?->email)
                    ->url(fn (KycSubmission $kyc): ?string => $kyc->user_id ? CustomerResource::getUrl('view', ['record' => $kyc->user_id]) : null),
                TextColumn::make('status')->badge()
                    ->color(fn (?string $state): string => match ((string) $state) {
                        'escalated' => 'danger',
                        'in_review' => 'warning',
                        'approved' => 'success',
                        'rejected' => 'danger',
                        default => 'gray',
                    }),
                TextColumn::make('risk_level')->label('Risk')->badge()
                    ->color(fn (?string $state): string => match ((string) $state) {
                        'high' => 'danger',
                        'medium' => 'warning',
                        default => 'gray',
                    }),
                TextColumn::make('why')->label('Why it waits')->wrap()
                    ->state(fn (KycSubmission $kyc): string => trim(implode(' · ', array_filter([
                        (string) $kyc->escalation_reason,
                        is_array($kyc->risk_flags) ? implode(', ', array_map('strval', $kyc->risk_flags)) : '',
                    ]))) ?: 'Didit is reviewing it'),
                TextColumn::make('provider_session_id')->label('Didit session')->copyable()->limit(14),
                TextColumn::make('submitted_at')->label('Sent')->since()->placeholder('-'),
                TextColumn::make('last_provider_sync_at')->label('Last asked Didit')->since()->placeholder('Never')->toggleable(),
            ])
            ->filters([
                SelectFilter::make('status')
                    ->options(['waiting' => 'Waiting for a decision', 'approved' => 'Approved', 'rejected' => 'Rejected', 'session_created' => 'Not finished by the customer'])
                    ->default('waiting')
                    ->query(fn ($query, array $data) => match ($data['value'] ?? null) {
                        'waiting' => $query->whereIn('status', self::WAITING),
                        null, '' => $query,
                        default => $query->where('status', $data['value']),
                    }),
            ])
            ->recordActions([
                Action::make('refresh')
                    ->label('Ask Didit now')
                    ->icon(Heroicon::OutlinedArrowPath)
                    ->color('gray')
                    ->action(function (KycSubmission $kyc): void {
                        Artisan::call('kyc:reconcile', ['--id' => $kyc->id]);
                        $kyc->refresh();
                        AdminAudit::record('kyc.refresh', 'Asked Didit about identity check #'.$kyc->id, $kyc);
                        Notification::make()->title('Didit says: '.$kyc->status)->success()->send();
                    }),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListKycQueue::route('/'),
        ];
    }
}
