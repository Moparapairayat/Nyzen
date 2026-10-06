<?php

namespace App\Filament\Resources\UsernameReservations\Pages;

use App\Filament\Resources\UsernameReservations\UsernameReservationResource;
use Filament\Actions\CreateAction;
use Filament\Resources\Pages\ListRecords;

class ListUsernameReservations extends ListRecords
{
    protected static string $resource = UsernameReservationResource::class;

    protected function getHeaderActions(): array
    {
        return [
            CreateAction::make(),
        ];
    }
}
