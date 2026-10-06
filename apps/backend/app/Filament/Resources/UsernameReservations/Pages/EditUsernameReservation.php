<?php

namespace App\Filament\Resources\UsernameReservations\Pages;

use App\Filament\Resources\UsernameReservations\UsernameReservationResource;
use App\Models\UsernameReservation;
use App\Support\AdminAudit;
use Filament\Actions\DeleteAction;
use Filament\Resources\Pages\EditRecord;

class EditUsernameReservation extends EditRecord
{
    protected static string $resource = UsernameReservationResource::class;

    protected function getHeaderActions(): array
    {
        return [
            DeleteAction::make(),
        ];
    }

    protected function afterSave(): void
    {
        /** @var UsernameReservation $record */
        $record = $this->getRecord();

        AdminAudit::record(
            'username_reservation.edit',
            "Updated reserved username @{$record->username}",
            $record,
        );
    }
}
