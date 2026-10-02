<?php

namespace App\Filament\Resources\Currencies\Pages;

use App\Filament\Resources\Currencies\CurrencyResource;
use App\Support\AdminAudit;
use Filament\Resources\Pages\CreateRecord;

class CreateCurrency extends CreateRecord
{
    protected static string $resource = CurrencyResource::class;

    /** @param array<string, mixed> $data */
    protected function mutateFormDataBeforeCreate(array $data): array
    {
        $data['code'] = strtoupper(trim((string) ($data['code'] ?? '')));

        return $data;
    }

    protected function afterCreate(): void
    {
        AdminAudit::record('currency.add', 'Added currency '.$this->getRecord()->getKey(), $this->getRecord());
    }
}
