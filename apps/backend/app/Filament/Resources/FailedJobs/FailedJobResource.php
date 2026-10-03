<?php

namespace App\Filament\Resources\FailedJobs;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\FailedJobs\Pages\ListFailedJobs;
use App\Models\FailedJob;
use App\Support\AdminAudit;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Infolists\Components\TextEntry;
use Filament\Notifications\Notification;
use Filament\Resources\Resource;
use Filament\Schemas\Components\Section;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Table;
use Illuminate\Support\Facades\Artisan;
use Throwable;
use UnitEnum;

/** Failed queue jobs that operations can inspect, retry, or discard. */
class FailedJobResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = FailedJob::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedExclamationTriangle;

    protected static string|UnitEnum|null $navigationGroup = 'Needs attention';

    protected static ?string $modelLabel = 'failed job';

    protected static ?string $slug = 'failed-jobs';

    protected static ?int $navigationSort = 10;

    public static function getNavigationLabel(): string
    {
        return __('admin.modules.failed_jobs');
    }

    protected static function ability(): string
    {
        return 'money.queues';
    }

    public static function getNavigationBadge(): ?string
    {
        $count = FailedJob::query()->count();

        return $count > 0 ? (string) $count : null;
    }

    public static function getNavigationBadgeColor(): ?string
    {
        return 'danger';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('failed_at', 'desc')
            ->columns([
                TextColumn::make('failed_at')->label('Failed')->dateTime()->sortable(),
                TextColumn::make('queue')->badge()->searchable(),
                TextColumn::make('uuid')->label('Job ID')->limit(16)->copyable()->searchable(),
                TextColumn::make('exception')->label('Error')->wrap()->state(fn (FailedJob $job): string => self::summary((string) $job->exception)),
            ])
            ->recordActions([
                Action::make('details')
                    ->label('Details')
                    ->icon(Heroicon::OutlinedEye)
                    ->modalSubmitAction(false)
                    ->modalCancelActionLabel('Close')
                    ->schema(fn (FailedJob $job): array => [
                        Section::make()->columns(2)->schema([
                            TextEntry::make('uuid')->label('Job ID')->state((string) $job->uuid)->copyable(),
                            TextEntry::make('queue')->state((string) $job->queue),
                            TextEntry::make('failed_at')->label('Failed')->state($job->failed_at?->toDayDateTimeString()),
                            TextEntry::make('exception')->label('Exception')->state((string) $job->exception)->columnSpanFull()->fontFamily('mono'),
                        ]),
                    ]),
                Action::make('retry')
                    ->label('Retry')
                    ->icon(Heroicon::OutlinedArrowPath)
                    ->color('warning')
                    ->requiresConfirmation()
                    ->modalDescription('This puts the job back on the queue. Confirm the underlying issue is ready to retry.')
                    ->action(fn (FailedJob $job): bool => self::retry($job)),
                Action::make('forget')
                    ->label('Forget')
                    ->icon(Heroicon::OutlinedTrash)
                    ->color('danger')
                    ->requiresConfirmation()
                    ->modalDescription('This permanently removes the failed-job record without retrying it.')
                    ->action(fn (FailedJob $job): bool => self::forget($job)),
            ]);
    }

    private static function retry(FailedJob $job): bool
    {
        try {
            $exitCode = Artisan::call('queue:retry', ['id' => (string) $job->uuid]);
            if ($exitCode !== 0) {
                throw new \RuntimeException(trim(Artisan::output()) ?: 'The queue refused the retry.');
            }
            AdminAudit::record('queue.retry', 'Retried failed job '.$job->uuid, $job, ['queue' => $job->queue]);
            Notification::make()->title('Job sent back to the queue')->success()->send();

            return true;
        } catch (Throwable $exception) {
            report($exception);
            Notification::make()->title('Could not retry the job')->body($exception->getMessage())->danger()->send();

            return false;
        }
    }

    private static function forget(FailedJob $job): bool
    {
        try {
            $exitCode = Artisan::call('queue:forget', ['id' => (string) $job->uuid]);
            if ($exitCode !== 0) {
                throw new \RuntimeException(trim(Artisan::output()) ?: 'The queue refused to forget the job.');
            }
            AdminAudit::record('queue.forget', 'Forgot failed job '.$job->uuid, $job, ['queue' => $job->queue]);
            Notification::make()->title('Failed job forgotten')->success()->send();

            return true;
        } catch (Throwable $exception) {
            report($exception);
            Notification::make()->title('Could not forget the job')->body($exception->getMessage())->danger()->send();

            return false;
        }
    }

    private static function summary(string $exception): string
    {
        $firstLine = trim((string) strtok($exception, "\r\n"));

        return mb_strimwidth($firstLine !== '' ? $firstLine : 'Unknown exception', 0, 140, '…');
    }

    public static function getPages(): array
    {
        return [
            'index' => ListFailedJobs::route('/'),
        ];
    }
}
