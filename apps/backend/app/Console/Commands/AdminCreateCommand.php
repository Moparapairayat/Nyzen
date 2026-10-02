<?php

namespace App\Console\Commands;

use App\Models\Admin;
use Illuminate\Console\Command;
use Illuminate\Support\Str;

/**
 * Adds someone to the team, or changes their role, from the server only: the panel itself never
 * creates the first owner. A new account gets a one-time password to change at first sign-in,
 * and sets up its authenticator app then.
 */
class AdminCreateCommand extends Command
{
    protected $signature = 'admin:create
        {email : Their work email}
        {--name= : Their name}
        {--role=support : owner | operations | support | compliance}
        {--deactivate : Turn the account off instead}';

    protected $description = 'Add a member of the NyZen team to the admin panel, change their role, or turn their account off.';

    public function handle(): int
    {
        $email = strtolower(trim((string) $this->argument('email')));
        if (! filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $this->error('That is not an email address.');

            return self::FAILURE;
        }
        $role = (string) $this->option('role');
        if (! in_array($role, Admin::ROLES, true)) {
            $this->error('Role must be one of: '.implode(', ', Admin::ROLES).'.');

            return self::FAILURE;
        }

        $admin = Admin::query()->where('email', $email)->first();
        if ($this->option('deactivate')) {
            if (! $admin instanceof Admin) {
                $this->error('No team member with that email.');

                return self::FAILURE;
            }
            $admin->update(['is_active' => false]);
            $this->info("{$email} can no longer sign in.");

            return self::SUCCESS;
        }

        if ($admin instanceof Admin) {
            $admin->update(['role' => $role, 'is_active' => true] + ($this->option('name') ? ['name' => (string) $this->option('name')] : []));
            $this->info("{$email} is now {$role}.");

            return self::SUCCESS;
        }

        $password = Str::password(20);
        Admin::query()->create([
            'name' => (string) ($this->option('name') ?: Str::before($email, '@')),
            'email' => $email,
            'password' => $password,
            'role' => $role,
            'is_active' => true,
        ]);
        $this->info("Added {$email} as {$role}.");
        $this->line("One-time password (shown once): {$password}");
        $this->line('At first sign-in they set up an authenticator app; change the password from the profile page.');

        return self::SUCCESS;
    }
}
