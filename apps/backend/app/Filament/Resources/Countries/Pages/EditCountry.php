<?php

namespace App\Filament\Resources\Countries\Pages;

use App\Filament\Resources\Countries\CountryResource;
use App\Support\AdminAudit;
use Filament\Resources\Pages\EditRecord;

class EditCountry extends EditRecord
{
    protected static string $resource = CountryResource::class;

    /** @param array<string, mixed> $data */
    protected function mutateFormDataBeforeSave(array $data): array
    {
        $data['name'] = trim((string) ($data['name'] ?? ''));
        $data['dial_code'] = trim((string) ($data['dial_code'] ?? ''));

        return $data;
    }

    protected function afterSave(): void
    {
        AdminAudit::record('country.edit', 'Updated country settings for '.$this->getRecord()->getKey(), $this->getRecord());
    }
}
