<?php

namespace App\Filament\Resources\Broadcasts;

use App\Filament\Resources\Broadcasts\Pages\CreateBroadcast;
use App\Filament\Resources\Broadcasts\Pages\ListBroadcasts;
use App\Models\AdminBroadcast;
use App\Support\AdminAudit;
use BackedEnum;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Resources\Resource;
use Filament\Schemas\Components\Utilities\Get;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Model;
use UnitEnum;

/** Announcements to customers: sent by the owner, never changed or taken back once sent. */
class BroadcastResource extends Resource
{
    protected static ?string $model = AdminBroadcast::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedMegaphone;

    protected static string|UnitEnum|null $navigationGroup = 'App';

    protected static ?string $navigationLabel = 'Announcements';

    protected static ?string $modelLabel = 'announcement';

    protected static ?string $slug = 'announcements';

    protected static ?int $navigationSort = 6;

    public static function canViewAny(): bool
    {
        return AdminAudit::may('app.manage');
    }

    public static function canCreate(): bool
    {
        return AdminAudit::may('app.manage');
    }

    public static function canEdit(Model $record): bool
    {
        return false;
    }

    public static function canDelete(Model $record): bool
    {
        return false;
    }

    public static function form(Schema $schema): Schema
    {
        return $schema->columns(1)->components([
            Select::make('audience')->options(AdminBroadcast::AUDIENCES)->required()->default('everyone')->live()
                ->helperText(fn (Get $get): string => number_format(AdminBroadcast::audienceQuery((string) ($get('audience') ?: 'everyone'))->count()).' customers will get it.'),
            TextInput::make('title')->required()->maxLength(60)->helperText('Shown as the notification title.'),
            Textarea::make('message')->required()->rows(4)->maxLength(240)->helperText('Short and plain: it is a phone notification.'),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('id', 'desc')
            ->columns([
                TextColumn::make('created_at')->label('Sent')->dateTime(),
                TextColumn::make('title')->description(fn (AdminBroadcast $broadcast): string => (string) $broadcast->message)->wrap(),
                TextColumn::make('audience')->formatStateUsing(fn (string $state): string => AdminBroadcast::AUDIENCES[$state] ?? $state),
                TextColumn::make('recipients')->label('Reached')
                    ->formatStateUsing(fn ($state, AdminBroadcast $broadcast): string => number_format((int) $state).($broadcast->finished_at ? '' : ' (sending…)')),
                TextColumn::make('admin.name')->label('By'),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListBroadcasts::route('/'),
            'create' => CreateBroadcast::route('/create'),
        ];
    }
}
