<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class SetAdminLocale
{
    /** @param Closure(Request): Response $next */
    public function handle(Request $request, Closure $next): Response
    {
        $admin = $request->user('admin');
        $locale = is_object($admin) ? strtolower((string) ($admin->locale ?? 'en')) : 'en';
        app()->setLocale(in_array($locale, ['en', 'bn'], true) ? $locale : 'en');

        return $next($request);
    }
}
