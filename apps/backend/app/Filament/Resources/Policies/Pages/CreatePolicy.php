<?php

namespace App\Filament\Resources\Policies\Pages;

use App\Filament\Resources\Policies\PolicyResource;
use App\Support\AdminAudit;
use Filament\Resources\Pages\CreateRecord;

class CreatePolicy extends CreateRecord
{
    protected static string $resource = PolicyResource::class;

    protected function afterCreate(): void
    {
        AdminAudit::record('policy.add', 'Added policy #'.$this->getRecord()->getKey(), $this->getRecord());
    }
}
