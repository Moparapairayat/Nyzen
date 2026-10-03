<?php

namespace App\Filament\Resources\BillPayouts\Pages;

use App\Filament\Resources\BillPayouts\BillPayoutResource;
use App\Filament\Resources\Payouts\Pages\ListPayouts;

class ListBillPayouts extends ListPayouts
{
    protected static string $resource = BillPayoutResource::class;
}
