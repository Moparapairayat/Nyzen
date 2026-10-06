<?php

namespace App\Filament\Resources\ServiceCatalogs\Pages;

use App\Filament\Resources\ServiceCatalogs\ServiceCatalogResource;
use App\Models\ServiceCatalogItem;
use App\Support\AdminAudit;
use Filament\Actions\DeleteAction;
use Filament\Resources\Pages\EditRecord;

class EditServiceCatalog extends EditRecord
{
    protected static string $resource = ServiceCatalogResource::class;

    protected function getHeaderActions(): array
    {
        return [
            DeleteAction::make(),
        ];
    }

    protected function afterSave(): void
    {
        /** @var ServiceCatalogItem $item */
        $item = $this->getRecord();

        AdminAudit::record(
            'service_catalog.edit',
            "Updated service catalog item {$item->title} ({$item->module}/{$item->code})",
            $item,
        );
    }
}
