<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\AdminAccess;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use Illuminate\View\View;

class RolePermissionController extends Controller
{
    public function index(): View
    {
        $roles = AdminAccess::allowedRoles();
        $matrix = (array) config('admin_panel.role_route_access', []);
        $implementedAdminRoutes = collect(Route::getRoutes()->getRoutesByName())
            ->keys()
            ->filter(fn ($name) => is_string($name) && Str::startsWith($name, 'admin.'))
            ->values();

        $roleStats = collect($roles)->map(function (string $role) use ($matrix, $implementedAdminRoutes): array {
            $patterns = array_values(array_filter((array) ($matrix[$role] ?? []), fn ($value) => is_string($value) && $value !== ''));
            $allowedImplemented = $implementedAdminRoutes
                ->filter(function (string $routeName) use ($patterns): bool {
                    foreach ($patterns as $pattern) {
                        if (Str::is($pattern, $routeName)) {
                            return true;
                        }
                    }

                    return false;
                })
                ->values();

            return [
                'role' => $role,
                'patterns' => $patterns,
                'implemented_route_count' => $allowedImplemented->count(),
                'implemented_routes' => $allowedImplemented->all(),
            ];
        })->values();

        $adminCounts = User::query()
            ->selectRaw('LOWER(role) as role_key, COUNT(*) as total')
            ->whereIn('role', $roles)
            ->groupBy('role_key')
            ->pluck('total', 'role_key');

        return view('admin.roles.index', [
            'roleStats' => $roleStats,
            'adminCounts' => $adminCounts,
            'implementedAdminRoutesCount' => $implementedAdminRoutes->count(),
        ]);
    }
}
