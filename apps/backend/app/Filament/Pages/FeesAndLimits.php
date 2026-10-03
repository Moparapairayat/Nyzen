<?php

namespace App\Filament\Pages;

use App\Support\AdjustableSettings;
use App\Support\AdminAudit;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Forms\Components\TextInput;
use Filament\Forms\Components\Toggle;
use Filament\Notifications\Notification;
use Filament\Pages\Page;
use Filament\Schemas\Components\Actions;
use Filament\Schemas\Components\EmbeddedSchema;
use Filament\Schemas\Components\Form;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;
use Illuminate\Support\Facades\DB;
use UnitEnum;

/**
 * What NyZen charges and allows, changed without a deploy: card and USDT fees, card limits and
 * the low-balance alert. Each stays inside a safe range; owner only; every change is written
 * down with its old and new value.
 */
class FeesAndLimits extends Page
{
    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedBanknotes;

    protected static string|UnitEnum|null $navigationGroup = 'App';

    protected static ?string $navigationLabel = 'Fees & limits';

    protected static ?string $title = 'Fees & limits';

    protected static ?string $slug = 'fees-and-limits';

    protected static ?int $navigationSort = 2;

    /** @var array<string, mixed>|null */
    public ?array $data = [];

    public static function canAccess(): bool
    {
        return AdminAudit::may('app.manage');
    }

    /** Form field names can't hold dots: a config path becomes one with "__". */
    private static function field(string $path): string
    {
        return str_replace('.', '__', $path);
    }

    public function mount(): void
    {
        $this->form->fill(collect(AdjustableSettings::DEFINITIONS)
            ->mapWithKeys(fn (array $definition, string $path): array => [self::field($path) => config($path)])
            ->all());
    }

    public function form(Schema $schema): Schema
    {
        $sections = collect(AdjustableSettings::DEFINITIONS)
            ->groupBy(fn (array $definition): string => $definition[0], preserveKeys: true)
            ->map(fn ($definitions, string $group) => Section::make($group)->columns(2)->schema(
                $definitions->map(function (array $definition, string $path) {
                    [, $label, $type] = $definition;
                    if ($type === 'bool') {
                        return Toggle::make(self::field($path))->label($label);
                    }

                    return TextInput::make(self::field($path))
                        ->label($label)
                        ->numeric()
                        ->required()
                        ->minValue($definition[3] ?? 0)
                        ->maxValue($definition[4] ?? null)
                        ->step($type === 'count' ? 1 : 0.01)
                        ->suffix(match ($type) {
                            'percent' => '%',
                            'count' => null,
                            default => str_contains($label, 'USDT') ? 'USDT' : 'USD',
                        })
                        ->helperText($definition[5] ?? null);
                })->values()->all(),
            ))
            ->values()
            ->all();

        return $schema->statePath('data')->components($sections);
    }

    public function content(Schema $schema): Schema
    {
        return $schema->components([
            Form::make([EmbeddedSchema::make('form')])
                ->id('form')
                ->livewireSubmitHandler('save')
                ->footer([
                    Actions::make([
                        Action::make('save')->label('Save fees & limits')->submit('save')->keyBindings(['mod+s']),
                    ])->sticky(),
                ]),
        ]);
    }

    public function save(): void
    {
        $data = $this->form->getState();
        $admin = AdminAudit::admin();
        $changes = [];

        foreach (AdjustableSettings::DEFINITIONS as $path => $definition) {
            $field = self::field($path);
            if (! array_key_exists($field, $data) || $data[$field] === null) {
                continue;
            }
            $value = $data[$field];
            if (! AdjustableSettings::allows($path, $value)) {
                Notification::make()->title($definition[1].' is out of range. Nothing was saved.')->danger()->send();

                return;
            }
            $new = AdjustableSettings::cast($path, is_bool($value) ? ($value ? '1' : '0') : (string) $value);
            $old = config($path);
            if ($new == $old) {
                continue;
            }
            $changes[$path] = ['from' => $old, 'to' => $new];
        }

        if ($changes === []) {
            Notification::make()->title('Nothing changed.')->send();

            return;
        }

        DB::transaction(function () use ($changes, $admin): void {
            foreach ($changes as $path => $change) {
                DB::table('admin_settings')->updateOrInsert(
                    ['key' => $path],
                    ['value' => is_bool($change['to']) ? ($change['to'] ? '1' : '0') : (string) $change['to'], 'updated_by' => $admin?->id, 'updated_at' => now(), 'created_at' => now()],
                );
            }
        });
        AdjustableSettings::forget();
        AdjustableSettings::apply();

        AdminAudit::record('app.fees', 'Changed '.count($changes).' fee or limit setting'.(count($changes) === 1 ? '' : 's'), null, $changes);
        Notification::make()->title('Saved. New orders and deposits use these from now on.')->success()->send();
    }
}
