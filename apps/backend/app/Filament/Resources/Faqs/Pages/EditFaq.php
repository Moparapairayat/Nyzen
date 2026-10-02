<?php

namespace App\Filament\Resources\Faqs\Pages;

use App\Filament\Resources\Faqs\FaqResource;
use App\Support\AdminAudit;
use Filament\Resources\Pages\EditRecord;

class EditFaq extends EditRecord
{
    protected static string $resource = FaqResource::class;

    protected function afterSave(): void
    {
        AdminAudit::record('faq.edit', 'Changed faq #'.$this->getRecord()->getKey(), $this->getRecord());
    }
}
