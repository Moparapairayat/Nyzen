<?php

namespace App\Filament\Resources\Policies\Pages;

use App\Filament\Resources\Policies\PolicyResource;
use App\Support\AdminAudit;
use Filament\Resources\Pages\EditRecord;

class EditPolicy extends EditRecord
{
    protected static string $resource = PolicyResource::class;

    protected function afterSave(): void
    {
        AdminAudit::record('policy.edit', 'Changed policy #'.$this->getRecord()->getKey(), $this->getRecord());
    }
}
