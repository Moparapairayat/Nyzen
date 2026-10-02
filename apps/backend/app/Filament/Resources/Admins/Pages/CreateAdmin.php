<?php

namespace App\Filament\Resources\Admins\Pages;

use App\Filament\Resources\Admins\AdminResource;
use App\Support\AdminAudit;
use Filament\Resources\Pages\CreateRecord;

class CreateAdmin extends CreateRecord
{
    protected static string $resource = AdminResource::class;

    protected function afterCreate(): void
    {
        AdminAudit::record('team.add', 'Added '.$this->getRecord()->getAttribute('email').' as '.$this->getRecord()->getAttribute('role'), $this->getRecord());
    }
}
