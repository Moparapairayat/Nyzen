<?php

namespace App\Filament\Resources\UsdtDepositAddresses\Pages;

use App\Filament\Resources\UsdtDepositAddresses\UsdtDepositAddressResource;
use App\Support\AdminAudit;
use Filament\Actions\CreateAction;
use Filament\Resources\Pages\ListRecords;

class ListUsdtDepositAddresses extends ListRecords
{
    protected static string $resource = UsdtDepositAddressResource::class;

    protected function getHeaderActions(): array
    {
        return [
            CreateAction::make()->visible(fn (): bool => AdminAudit::may('money.queues')),
        ];
    }
}
