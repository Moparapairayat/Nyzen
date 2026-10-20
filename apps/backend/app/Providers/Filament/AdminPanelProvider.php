<?php

namespace App\Providers\Filament;

use App\Http\Controllers\Admin\OpenSupportAttachmentController;
use App\Http\Middleware\SetAdminLocale;
use Filament\Auth\MultiFactor\App\AppAuthentication;
use Filament\Http\Middleware\Authenticate;
use Filament\Http\Middleware\AuthenticateSession;
use Filament\Http\Middleware\DisableBladeIconComponents;
use Filament\Http\Middleware\DispatchServingFilamentEvent;
use Filament\Navigation\NavigationGroup;
use Filament\Panel;
use Filament\PanelProvider;
use Filament\Support\Colors\Color;
use Filament\Support\Icons\Heroicon;
use Filament\View\PanelsRenderHook;
use Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Foundation\Http\Middleware\VerifyCsrfToken;
use Illuminate\Routing\Middleware\SubstituteBindings;
use Illuminate\Session\Middleware\StartSession;
use Illuminate\Support\Facades\Route;
use Illuminate\View\Middleware\ShareErrorsFromSession;

/**
 * The admin panel for the NyZen team (owner, operations, support, compliance), at /admin or on
 * its own domain (ADMIN_DOMAIN, e.g. admin.nyzen.one). Team accounts are separate from customer
 * accounts, and every account must use an authenticator app.
 */
class AdminPanelProvider extends PanelProvider
{
    public function panel(Panel $panel): Panel
    {
        $panel = $panel
            ->default()
            ->id('admin')
            ->path('admin')
            ->authGuard('admin')
            ->login()
            ->profile(isSimple: false)
            ->multiFactorAuthentication([
                AppAuthentication::make()->recoverable(),
            ], isRequired: true)
            ->brandName(fn (): string => __('admin.brand'))
            ->brandLogo(fn () => view('filament.admin.logo'))
            ->brandLogoHeight('2.4rem')
            ->favicon(asset('brand/favicon.png'))
            ->font('Plus Jakarta Sans')
            ->colors([
                'primary' => Color::hex('#007A6C'),
                'secondary' => Color::hex('#2563EB'),
                'danger' => Color::Rose,
                'warning' => Color::Amber,
                'success' => Color::Emerald,
                'info' => Color::Cyan,
                'gray' => Color::Zinc,
            ])
            ->spa()
            ->unsavedChangesAlerts()
            ->globalSearchKeyBindings(['command+k', 'ctrl+k'])
            ->sidebarCollapsibleOnDesktop()
            ->sidebarWidth('17.5rem')
            ->collapsedSidebarWidth('4.75rem')
            ->navigationGroups([
                NavigationGroup::make(fn (): string => __('admin.groups.needs_attention'))
                    ->icon(Heroicon::OutlinedExclamationTriangle),
                NavigationGroup::make(fn (): string => __('admin.groups.customers'))
                    ->icon(Heroicon::OutlinedUsers),
                NavigationGroup::make(fn (): string => __('admin.groups.treasury'))
                    ->icon(Heroicon::OutlinedScale),
                NavigationGroup::make(fn (): string => __('admin.groups.support'))
                    ->icon(Heroicon::OutlinedLifebuoy),
                NavigationGroup::make(fn (): string => __('admin.groups.app'))
                    ->icon(Heroicon::OutlinedSquares2x2),
                NavigationGroup::make(fn (): string => __('admin.groups.team'))
                    ->icon(Heroicon::OutlinedShieldCheck),
            ])
            ->renderHook(PanelsRenderHook::HEAD_END, fn () => view('filament.admin.styles'))
            ->discoverResources(in: app_path('Filament/Resources'), for: 'App\Filament\Resources')
            ->discoverPages(in: app_path('Filament/Pages'), for: 'App\Filament\Pages')
            ->discoverWidgets(in: app_path('Filament/Widgets'), for: 'App\Filament\Widgets')
            ->widgets([])
            ->middleware([
                EncryptCookies::class,
                AddQueuedCookiesToResponse::class,
                StartSession::class,
                AuthenticateSession::class,
                ShareErrorsFromSession::class,
                VerifyCsrfToken::class,
                SubstituteBindings::class,
                DisableBladeIconComponents::class,
                DispatchServingFilamentEvent::class,
            ])
            ->authMiddleware([
                Authenticate::class,
                SetAdminLocale::class,
            ])
            // A customer's support file, through a fresh short-lived link (see the controller).
            ->authenticatedRoutes(function (): void {
                Route::get('support-attachments/{attachment}', OpenSupportAttachmentController::class)
                    ->name('support-attachment');
            });

        $domain = trim((string) config('services.admin.domain', ''));
        if ($domain !== '') {
            $panel->domain($domain)->path('');
        }

        return $panel;
    }
}
