<?php

namespace App\Filament\Resources\EducationPayouts\Pages;

use App\Filament\Resources\EducationPayouts\EducationPayoutResource;
use App\Filament\Resources\Payouts\Pages\ListPayouts;

class ListEducationPayouts extends ListPayouts
{
    protected static string $resource = EducationPayoutResource::class;
}
