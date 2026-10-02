<?php

namespace App\Filament\Resources\ContactMessages\Pages;

use App\Filament\Resources\ContactMessages\ContactMessageResource;
use App\Models\ContactMessage;
use Filament\Resources\Pages\ListRecords;
use Filament\Schemas\Components\Tabs\Tab;
use Illuminate\Database\Eloquent\Builder;

class ListContactMessages extends ListRecords
{
    protected static string $resource = ContactMessageResource::class;

    public function getTabs(): array
    {
        $unhandledCount = ContactMessage::query()->whereNull('handled_at')->count();

        return [
            'all' => Tab::make('All Inquiries'),
            'pending' => Tab::make('Pending')
                ->badge($unhandledCount > 0 ? (string) $unhandledCount : null)
                ->badgeColor('warning')
                ->modifyQueryUsing(fn (Builder $query) => $query->whereNull('handled_at')),
            'resolved' => Tab::make('Resolved')
                ->modifyQueryUsing(fn (Builder $query) => $query->whereNotNull('handled_at')),
        ];
    }
}
