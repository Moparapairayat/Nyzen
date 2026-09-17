<?php

namespace App\Http\Middleware;

use App\Support\AdminAccess;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureAdmin
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (! $user) {
            return redirect()->route('admin.login');
        }

        $role = strtolower(trim((string) ($user->role ?? '')));
        if (! AdminAccess::isAdminRole($role)) {
            abort(403, 'Admin access only.');
        }

        $routeName = (string) optional($request->route())->getName();
        if (! AdminAccess::canAccessRouteName($role, $routeName)) {
            abort(403, 'You do not have permission to access this area.');
        }

        return $next($request);
    }
}
