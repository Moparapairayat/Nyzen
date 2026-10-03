<?php

namespace App\Filament\Resources\Admins;

use App\Filament\Resources\Admins\Pages\CreateAdmin;
use App\Filament\Resources\Admins\Pages\EditAdmin;
use App\Filament\Resources\Admins\Pages\ListAdmins;
use App\Models\Admin;
use App\Support\AdminAudit;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Actions\EditAction;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\TextInput;
use Filament\Forms\Components\Toggle;
use Filament\Notifications\Notification;
use Filament\Resources\Resource;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\IconColumn;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Model;
use UnitEnum;

/** The team: only the owner adds people, sets their role, turns accounts off, or resets 2FA. */
class AdminResource extends Resource
{
    protected static ?string $model = Admin::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedShieldCheck;

    protected static string|UnitEnum|null $navigationGroup = 'Team';

    protected static ?string $navigationLabel = 'Team members';

    protected static ?string $modelLabel = 'team member';

    protected static ?string $slug = 'team';

    public const ROLE_LABELS = [
        Admin::OWNER => 'Owner: everything',
        Admin::OPERATIONS => 'Operations: money queues and customers',
        Admin::SUPPORT => 'Support: tickets and customers (read)',
        Admin::COMPLIANCE => 'Compliance: customers, identity and audit log (read)',
    ];

    private static function isOwner(): bool
    {
        return AdminAudit::admin()?->role === Admin::OWNER && AdminAudit::admin()?->is_active;
    }

    public static function canViewAny(): bool
    {
        return self::isOwner();
    }

    public static function canCreate(): bool
    {
        return self::isOwner();
    }

    public static function canEdit(Model $record): bool
    {
        return self::isOwner();
    }

    public static function canDelete(Model $record): bool
    {
        return false;
    }

    public static function form(Schema $schema): Schema
    {
        return $schema->components([
            TextInput::make('name')->required()->maxLength(120),
            TextInput::make('email')->email()->required()->maxLength(190)->unique(ignoreRecord: true),
            Select::make('role')->options(self::ROLE_LABELS)->required()->default(Admin::SUPPORT),
            Select::make('locale')->label(__('admin.language'))->options(['en' => 'English', 'bn' => 'বাংলা'])->required()->default('en'),
            Toggle::make('is_active')->label('Can sign in')->default(true),
            TextInput::make('password')
                ->label(fn (string $operation): string => $operation === 'create' ? 'One-time password' : 'New password (leave empty to keep)')
                ->password()->revealable()
                ->minLength(12)
                ->required(fn (string $operation): bool => $operation === 'create')
                ->dehydrated(fn (?string $state): bool => filled($state))
                ->helperText('At least 12 characters. They set up their authenticator app at first sign-in.'),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->columns([
                TextColumn::make('name')->searchable(),
                TextColumn::make('email')->searchable(),
                TextColumn::make('role')->badge()->color(fn (string $state): string => $state === Admin::OWNER ? 'danger' : 'primary'),
                IconColumn::make('is_active')->label('Active')->boolean(),
                IconColumn::make('two_factor')->label('2FA')->boolean()
                    ->state(fn (Admin $admin): bool => filled($admin->getAppAuthenticationSecret())),
                TextColumn::make('last_login_at')->label('Last sign-in')->since()->placeholder('Never'),
            ])
            ->recordActions([
                EditAction::make(),
                Action::make('resetTwoFactor')
                    ->label('Reset 2FA')
                    ->icon(Heroicon::OutlinedKey)
                    ->color('warning')
                    ->visible(fn (Admin $admin): bool => filled($admin->getAppAuthenticationSecret()))
                    ->requiresConfirmation()
                    ->modalDescription('For someone who lost their phone: they set up a new authenticator app at their next sign-in.')
                    ->action(function (Admin $admin): void {
                        $admin->saveAppAuthenticationSecret(null);
                        $admin->saveAppAuthenticationRecoveryCodes(null);
                        AdminAudit::record('team.reset_2fa', 'Reset 2FA for '.$admin->email, $admin);
                        Notification::make()->title('2FA reset')->success()->send();
                    }),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListAdmins::route('/'),
            'create' => CreateAdmin::route('/create'),
            'edit' => EditAdmin::route('/{record}/edit'),
        ];
    }
}
