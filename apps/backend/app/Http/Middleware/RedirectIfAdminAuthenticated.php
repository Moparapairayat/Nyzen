<?php

namespace App\Http\Middleware;

use App\Support\AdminAccess;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RedirectIfAdminAuthenticated
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if (! $user) {
            return $next($request);
        }

        $role = strtolower(trim((string) ($user->role ?? '')));
        if (AdminAccess::isAdminRole($role)) {
            return redirect()->route('admin.dashboard');
        }

        return $next($request);
    }
}
