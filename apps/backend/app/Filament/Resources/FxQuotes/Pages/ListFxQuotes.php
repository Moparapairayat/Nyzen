<?php

namespace App\Filament\Resources\FxQuotes\Pages;

use App\Filament\Resources\FxQuotes\FxQuoteResource;
use Filament\Resources\Pages\ListRecords;

class ListFxQuotes extends ListRecords
{
    protected static string $resource = FxQuoteResource::class;
}

