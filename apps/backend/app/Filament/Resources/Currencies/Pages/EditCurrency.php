<?php

namespace App\Filament\Resources\Currencies\Pages;

use App\Filament\Resources\Currencies\CurrencyResource;
use App\Support\AdminAudit;
use Filament\Resources\Pages\EditRecord;

class EditCurrency extends EditRecord
{
    protected static string $resource = CurrencyResource::class;

    protected function afterSave(): void
    {
        AdminAudit::record('currency.edit', 'Updated currency settings for '.$this->getRecord()->getKey(), $this->getRecord());
    }
}
