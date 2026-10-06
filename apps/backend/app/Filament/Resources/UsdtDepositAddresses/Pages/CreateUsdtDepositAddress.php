<?php

namespace App\Filament\Resources\UsdtDepositAddresses\Pages;

use App\Filament\Resources\UsdtDepositAddresses\UsdtDepositAddressResource;
use App\Models\UsdtDepositAddress;
use App\Support\AdminAudit;
use Filament\Resources\Pages\CreateRecord;

class CreateUsdtDepositAddress extends CreateRecord
{
    protected static string $resource = UsdtDepositAddressResource::class;

    /** @param array<string, mixed> $data */
    protected function mutateFormDataBeforeCreate(array $data): array
    {
        $data['webhook_token_hash'] = hash('sha256', \Illuminate\Support\Str::random(40));

        return $data;
    }

    protected function afterCreate(): void
    {
        /** @var UsdtDepositAddress $record */
        $record = $this->getRecord();

        AdminAudit::record(
            'usdt_address.create',
            "Added new USDT deposit address {$record->address} ({$record->network})",
            $record,
        );
    }
}
