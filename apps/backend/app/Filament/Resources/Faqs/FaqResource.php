<?php

namespace App\Filament\Resources\Faqs;

use App\Filament\Concerns\ManagedContent;
use App\Filament\Resources\Faqs\Pages\CreateFaq;
use App\Filament\Resources\Faqs\Pages\EditFaq;
use App\Filament\Resources\Faqs\Pages\ListFaqs;
use App\Models\AppFaq;
use App\Support\AdminAudit;
use BackedEnum;
use Filament\Actions\DeleteAction;
use Filament\Actions\EditAction;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Forms\Components\Toggle;
use Filament\Resources\Resource;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\IconColumn;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Table;
use UnitEnum;

/** The questions and answers the app's help screen shows, in order. */
class FaqResource extends Resource
{
    use ManagedContent;

    protected static ?string $model = AppFaq::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedQuestionMarkCircle;

    protected static string|UnitEnum|null $navigationGroup = 'App';

    protected static ?string $navigationLabel = 'FAQs';

    protected static ?string $modelLabel = 'FAQ';

    protected static ?string $slug = 'faqs';

    protected static ?int $navigationSort = 3;

    protected static function ability(): string
    {
        return 'content.manage';
    }

    public static function form(Schema $schema): Schema
    {
        return $schema->columns(1)->components([
            TextInput::make('question')->required()->maxLength(255),
            Textarea::make('answer')->required()->rows(6)->maxLength(5000),
            TextInput::make('sort_order')->label('Order')->numeric()->default(0)->helperText('Smaller comes first.'),
            Toggle::make('is_active')->label('Shown in the app')->default(true),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('sort_order')
            ->reorderable('sort_order')
            ->columns([
                TextColumn::make('question')->searchable()->wrap(),
                TextColumn::make('answer')->limit(80)->wrap()->toggleable(),
                IconColumn::make('is_active')->label('Shown')->boolean(),
            ])
            ->recordActions([
                EditAction::make(),
                DeleteAction::make()->after(fn (AppFaq $record) => AdminAudit::record('faq.remove', 'Removed FAQ "'.mb_substr((string) $record->question, 0, 80).'"')),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListFaqs::route('/'),
            'create' => CreateFaq::route('/create'),
            'edit' => EditFaq::route('/{record}/edit'),
        ];
    }
}
