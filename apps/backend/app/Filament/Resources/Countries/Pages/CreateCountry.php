<?php

namespace App\Filament\Resources\Countries\Pages;

use App\Filament\Resources\Countries\CountryResource;
use App\Models\Country;
use App\Support\AdminAudit;
use Filament\Resources\Pages\CreateRecord;

class CreateCountry extends CreateRecord
{
    protected static string $resource = CountryResource::class;

    /** @param array<string, mixed> $data */
    protected function mutateFormDataBeforeCreate(array $data): array
    {
        $data['code'] = strtoupper(trim((string) ($data['code'] ?? '')));
        $data['name'] = trim((string) ($data['name'] ?? ''));
        $data['dial_code'] = trim((string) ($data['dial_code'] ?? ''));

        return $data;
    }

    protected function afterCreate(): void
    {
        /** @var Country $country */
        $country = $this->getRecord();

        AdminAudit::record(
            'country.add',
            'Added country '.$country->name.' ('.$country->dial_code.')',
            $country,
        );
    }
}
