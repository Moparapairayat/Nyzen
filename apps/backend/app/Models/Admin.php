<?php

namespace App\Models;

use Filament\Auth\MultiFactor\App\Concerns\InteractsWithAppAuthentication;
use Filament\Auth\MultiFactor\App\Concerns\InteractsWithAppAuthenticationRecovery;
use Filament\Auth\MultiFactor\App\Contracts\HasAppAuthentication;
use Filament\Auth\MultiFactor\App\Contracts\HasAppAuthenticationRecovery;
use Filament\Models\Contracts\FilamentUser;
use Filament\Models\Contracts\HasName;
use Filament\Panel;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

/**
 * Someone on the NyZen team, signed in to the admin panel. What they may do follows their role:
 *   owner:       everything, including the team itself and the audit log;
 *   operations:  the money queues (USDT, cards, MFS, payouts), customers, the dashboard;
 *   support:     customers (read), support tickets, FAQs and policies;
 *   compliance:  KYC, customers and the audit log, to read.
 *
 * @property int $id
 * @property string $name
 * @property string $email
 * @property string $role
 * @property bool $is_active
 */
class Admin extends Authenticatable implements FilamentUser, HasAppAuthentication, HasAppAuthenticationRecovery, HasName
{
    use InteractsWithAppAuthentication;
    use InteractsWithAppAuthenticationRecovery;
    use Notifiable;

    public const OWNER = 'owner';

    public const OPERATIONS = 'operations';

    public const SUPPORT = 'support';

    public const COMPLIANCE = 'compliance';

    public const ROLES = [self::OWNER, self::OPERATIONS, self::SUPPORT, self::COMPLIANCE];

    /** What each role may do; the owner may do everything. */
    private const ABILITIES = [
        self::OPERATIONS => ['dashboard', 'customers.view', 'customers.manage', 'money.queues', 'tickets.view'],
        self::SUPPORT => ['dashboard', 'customers.view', 'tickets.view', 'tickets.reply', 'content.manage'],
        self::COMPLIANCE => ['dashboard', 'customers.view', 'kyc.view', 'audit.view', 'tickets.view'],
    ];

    protected $fillable = ['name', 'email', 'password', 'role', 'locale', 'is_active'];

    protected $hidden = ['password', 'remember_token'];

    protected function casts(): array
    {
        return [
            'password' => 'hashed',
            'is_active' => 'boolean',
            'last_login_at' => 'datetime',
        ];
    }

    public function canAccessPanel(Panel $panel): bool
    {
        return $this->is_active && in_array($this->role, self::ROLES, true);
    }

    public function getFilamentName(): string
    {
        return $this->name;
    }

    public function may(string $ability): bool
    {
        if (! $this->is_active) {
            return false;
        }

        return $this->role === self::OWNER || in_array($ability, self::ABILITIES[$this->role] ?? [], true);
    }
}
