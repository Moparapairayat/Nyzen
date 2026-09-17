<?php

namespace App\Support;

use Illuminate\Support\Str;

class AdminAccess
{
    /**
     * @return array<int, string>
     */
    public static function allowedRoles(): array
    {
        $roles = config('admin_panel.allowed_roles', ['admin', 'super_admin']);

        if (! is_array($roles)) {
            return ['admin', 'super_admin'];
        }

        return array_values(array_filter(array_map(function ($role): string {
            return strtolower(trim((string) $role));
        }, $roles), fn (string $role): bool => $role !== ''));
    }

    public static function isAdminRole(?string $role): bool
    {
        $normalized = strtolower(trim((string) $role));
        if ($normalized === '') {
            return false;
        }

        return in_array($normalized, self::allowedRoles(), true);
    }

    public static function canAccessRouteName(?string $role, ?string $routeName): bool
    {
        $normalizedRole = strtolower(trim((string) $role));
        $normalizedRoute = trim((string) $routeName);

        if ($normalizedRole === '' || $normalizedRoute === '') {
            return false;
        }

        $map = config('admin_panel.role_route_access', []);
        $patterns = $map[$normalizedRole] ?? [];
        if (! is_array($patterns) || count($patterns) === 0) {
            return false;
        }

        foreach ($patterns as $pattern) {
            if (is_string($pattern) && Str::is($pattern, $normalizedRoute)) {
                return true;
            }
        }

        return false;
    }
}
