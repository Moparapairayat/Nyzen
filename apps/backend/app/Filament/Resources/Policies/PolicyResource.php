<?php

namespace App\Filament\Resources\Policies;

use App\Filament\Concerns\ManagedContent;
use App\Filament\Resources\Policies\Pages\CreatePolicy;
use App\Filament\Resources\Policies\Pages\EditPolicy;
use App\Filament\Resources\Policies\Pages\ListPolicies;
use App\Models\AppPolicy;
use BackedEnum;
use Filament\Actions\EditAction;
use Filament\Forms\Components\MarkdownEditor;
use Filament\Forms\Components\TextInput;
use Filament\Forms\Components\Toggle;
use Filament\Resources\Resource;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\IconColumn;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Table;
use UnitEnum;

/**
 * Terms, privacy and the other policies the app shows. Never removed (customers accepted them),
 * only hidden or changed.
 */
class PolicyResource extends Resource
{
    use ManagedContent;

    protected static ?string $model = AppPolicy::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedDocumentText;

    protected static string|UnitEnum|null $navigationGroup = 'App';

    protected static ?string $navigationLabel = 'Policies';

    protected static ?string $modelLabel = 'policy';

    protected static ?string $slug = 'policies';

    protected static ?int $navigationSort = 4;

    protected static function ability(): string
    {
        return 'content.manage';
    }

    protected static function canRemove(): bool
    {
        return false;
    }

    public static function form(Schema $schema): Schema
    {
        return $schema->columns(2)->components([
            TextInput::make('title')->required()->maxLength(160),
            TextInput::make('key')->label('Key (used by the app)')->required()->alphaDash()->maxLength(60)->unique(ignoreRecord: true)
                ->helperText('e.g. terms, privacy, refunds'),
            MarkdownEditor::make('content')->required()->columnSpanFull(),
            TextInput::make('sort_order')->label('Order')->numeric()->default(0),
            Toggle::make('is_active')->label('Shown in the app')->default(true),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('sort_order')
            ->columns([
                TextColumn::make('title')->searchable(),
                TextColumn::make('key')->badge(),
                IconColumn::make('is_active')->label('Shown')->boolean(),
                TextColumn::make('updated_at')->label('Changed')->since(),
            ])
            ->recordActions([EditAction::make()]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListPolicies::route('/'),
            'create' => CreatePolicy::route('/create'),
            'edit' => EditPolicy::route('/{record}/edit'),
        ];
    }
}
