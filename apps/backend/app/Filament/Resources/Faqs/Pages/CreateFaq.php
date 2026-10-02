<?php

namespace App\Filament\Resources\Faqs\Pages;

use App\Filament\Resources\Faqs\FaqResource;
use App\Support\AdminAudit;
use Filament\Resources\Pages\CreateRecord;

class CreateFaq extends CreateRecord
{
    protected static string $resource = FaqResource::class;

    protected function afterCreate(): void
    {
        AdminAudit::record('faq.add', 'Added faq #'.$this->getRecord()->getKey(), $this->getRecord());
    }
}
