<?php

namespace App\Filament\Resources\Broadcasts\Pages;

use App\Filament\Resources\Broadcasts\BroadcastResource;
use App\Jobs\SendAdminBroadcast;
use App\Models\AdminBroadcast;
use App\Support\AdminAudit;
use Filament\Actions\Action;
use Filament\Resources\Pages\CreateRecord;

/** Writing an announcement, then sending it after a last look at who gets it. */
class CreateBroadcast extends CreateRecord
{
    protected static string $resource = BroadcastResource::class;

    protected static bool $canCreateAnother = false;

    protected function getCreateFormAction(): Action
    {
        return parent::getCreateFormAction()
            ->label('Send')
            ->requiresConfirmation()
            ->modalHeading('Send this announcement?')
            ->modalDescription(fn (): string => 'It goes to '.number_format(AdminBroadcast::audienceQuery((string) ($this->data['audience'] ?? 'everyone'))->count()).' customers now, and can’t be taken back.')
            ->modalSubmitActionLabel('Send it');
    }

    /** @param  array<string, mixed>  $data */
    protected function mutateFormDataBeforeCreate(array $data): array
    {
        return $data + ['admin_id' => AdminAudit::admin()?->id];
    }

    protected function afterCreate(): void
    {
        /** @var AdminBroadcast $broadcast */
        $broadcast = $this->getRecord();
        AdminAudit::record('broadcast.send', 'Sent the announcement "'.$broadcast->title.'" to '.(AdminBroadcast::AUDIENCES[$broadcast->audience] ?? $broadcast->audience), $broadcast);
        SendAdminBroadcast::dispatch($broadcast->id);
    }
}
