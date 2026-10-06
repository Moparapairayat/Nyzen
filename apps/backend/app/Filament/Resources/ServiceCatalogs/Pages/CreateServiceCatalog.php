<?php

namespace App\Filament\Resources\ServiceCatalogs\Pages;

use App\Filament\Resources\ServiceCatalogs\ServiceCatalogResource;
use App\Models\ServiceCatalogItem;
use App\Support\AdminAudit;
use Filament\Resources\Pages\CreateRecord;

class CreateServiceCatalog extends CreateRecord
{
    protected static string $resource = ServiceCatalogResource::class;

    protected function afterCreate(): void
    {
        /** @var ServiceCatalogItem $item */
        $item = $this->getRecord();

        AdminAudit::record(
            'service_catalog.create',
            "Added service catalog item {$item->title} ({$item->module}/{$item->code})",
            $item,
        );
    }
}
