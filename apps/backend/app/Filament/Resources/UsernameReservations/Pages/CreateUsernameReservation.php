<?php

namespace App\Filament\Resources\UsernameReservations\Pages;

use App\Filament\Resources\UsernameReservations\UsernameReservationResource;
use App\Models\UsernameReservation;
use App\Support\AdminAudit;
use Filament\Resources\Pages\CreateRecord;

class CreateUsernameReservation extends CreateRecord
{
    protected static string $resource = UsernameReservationResource::class;

    protected function afterCreate(): void
    {
        /** @var UsernameReservation $record */
        $record = $this->getRecord();

        AdminAudit::record(
            'username_reservation.create',
            "Reserved VIP username @{$record->username} ({$record->reason})",
            $record,
        );
    }
}
