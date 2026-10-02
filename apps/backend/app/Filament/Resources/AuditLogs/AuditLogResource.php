<?php

namespace App\Filament\Resources\AuditLogs;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\AuditLogs\Pages\ListAuditLogs;
use App\Models\AdminAuditLog;
use BackedEnum;
use Filament\Resources\Resource;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use UnitEnum;

/** Who in the team did what, when, and from where. Read only, for the owner and compliance. */
class AuditLogResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = AdminAuditLog::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedClipboardDocumentList;

    protected static string|UnitEnum|null $navigationGroup = 'Team';

    protected static ?string $navigationLabel = 'Audit log';

    protected static ?string $modelLabel = 'audit entry';

    protected static ?string $slug = 'audit-log';

    protected static function ability(): string
    {
        return 'audit.view';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('id', 'desc')
            ->columns([
                TextColumn::make('created_at')->label('When')->dateTime()->sortable(),
                TextColumn::make('admin.name')->label('Who')->placeholder('-'),
                TextColumn::make('action')->badge(),
                TextColumn::make('summary')->wrap()->searchable(),
                TextColumn::make('details')->label('Details')
                    ->formatStateUsing(fn ($state): string => is_array($state) ? json_encode($state, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : (string) $state)
                    ->limit(80)->toggleable(isToggledHiddenByDefault: true),
                TextColumn::make('ip')->label('From')->toggleable(isToggledHiddenByDefault: true),
            ])
            ->filters([
                SelectFilter::make('action')->options(fn (): array => AdminAuditLog::query()->distinct()->orderBy('action')->pluck('action', 'action')->all()),
                SelectFilter::make('admin_id')->label('Who')->relationship('admin', 'name'),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListAuditLogs::route('/'),
        ];
    }
}
