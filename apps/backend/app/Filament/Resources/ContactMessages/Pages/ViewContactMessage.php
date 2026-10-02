<?php

namespace App\Filament\Resources\ContactMessages\Pages;

use App\Filament\Resources\ContactMessages\ContactMessageResource;
use App\Models\ContactMessage;
use App\Support\AdminAudit;
use Filament\Actions\Action;
use Filament\Notifications\Notification;
use Filament\Resources\Pages\ViewRecord;
use Filament\Support\Icons\Heroicon;

class ViewContactMessage extends ViewRecord
{
    protected static string $resource = ContactMessageResource::class;

    protected function getHeaderActions(): array
    {
        return [
            Action::make('replyEmail')
                ->label('Email reply')
                ->icon(Heroicon::OutlinedPaperAirplane)
                ->color('primary')
                ->url(fn (): string => 'mailto:'.$this->record->email.'?subject='.rawurlencode('NyZen Support: Regarding your inquiry ('.ucfirst($this->record->topic).')'))
                ->openUrlInNewTab(),
            Action::make('resolve')
                ->label('Mark as resolved')
                ->icon(Heroicon::OutlinedCheckCircle)
                ->color('success')
                ->visible(fn (): bool => $this->record->handled_at === null)
                ->action(function (): void {
                    /** @var ContactMessage $record */
                    $record = $this->record;
                    $record->forceFill(['handled_at' => now()])->save();
                    AdminAudit::record('contact_message.resolve', 'Resolved contact inquiry #'.$record->id, $record);
                    Notification::make()->title('Inquiry marked as resolved')->success()->send();
                }),
            Action::make('reopen')
                ->label('Reopen inquiry')
                ->icon(Heroicon::OutlinedArrowPath)
                ->color('gray')
                ->visible(fn (): bool => $this->record->handled_at !== null)
                ->action(function (): void {
                    /** @var ContactMessage $record */
                    $record = $this->record;
                    $record->forceFill(['handled_at' => null])->save();
                    AdminAudit::record('contact_message.reopen', 'Reopened contact inquiry #'.$record->id, $record);
                    Notification::make()->title('Inquiry reopened')->send();
                }),
        ];
    }
}
