<?php

namespace App\Filament\Resources\CardReviews\Pages;

use App\Filament\Resources\CardReviews\CardReviewResource;
use Filament\Resources\Pages\ListRecords;

class ListCardReviews extends ListRecords
{
    protected static string $resource = CardReviewResource::class;
}
