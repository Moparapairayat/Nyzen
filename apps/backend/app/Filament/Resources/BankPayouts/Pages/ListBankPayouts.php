<?php

namespace App\Filament\Resources\BankPayouts\Pages;

use App\Filament\Resources\BankPayouts\BankPayoutResource;
use App\Filament\Resources\Payouts\Pages\ListPayouts;

class ListBankPayouts extends ListPayouts
{
    protected static string $resource = BankPayoutResource::class;
}
