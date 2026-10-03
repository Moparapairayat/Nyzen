<?php

namespace App\Filament\Resources\KycWebhookEvents\Pages;

use App\Filament\Resources\KycWebhookEvents\KycWebhookEventResource;
use Filament\Resources\Pages\ListRecords;

class ListKycWebhookEvents extends ListRecords
{
    protected static string $resource = KycWebhookEventResource::class;
}
