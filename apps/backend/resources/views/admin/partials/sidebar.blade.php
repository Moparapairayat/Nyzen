@php
    $menuPath = resource_path('views/admin/partials/menu.json');
    $menus = [];
    if (is_file($menuPath)) {
        $menus = json_decode(file_get_contents($menuPath), true) ?: [];
    }

    $currentRole = strtolower(trim((string) optional(auth()->user())->role));

    $normalizePatterns = function ($menu) {
        $patterns = [];
        $menuActive = $menu['menu_active'] ?? null;
        if (is_string($menuActive) && $menuActive !== '') {
            $patterns[] = $menuActive;
        } elseif (is_array($menuActive)) {
            foreach ($menuActive as $activePattern) {
                if (is_string($activePattern) && $activePattern !== '') {
                    $patterns[] = $activePattern;
                }
            }
        }

        if (empty($patterns) && !empty($menu['route_name']) && is_string($menu['route_name'])) {
            $patterns[] = $menu['route_name'];
        }

        return $patterns;
    };

    $isMenuActive = function ($menu) use (&$isMenuActive, $normalizePatterns) {
        $patterns = $normalizePatterns($menu);
        foreach ($patterns as $pattern) {
            if (request()->routeIs($pattern)) {
                return true;
            }
        }
        if (!empty($menu['submenu']) && is_array($menu['submenu'])) {
            foreach ($menu['submenu'] as $sub) {
                if ($isMenuActive($sub)) {
                    return true;
                }
            }
        }
        return false;
    };

    $routeNameOf = fn ($menu) => is_array($menu) ? ($menu['route_name'] ?? null) : null;

    $isImplemented = function ($menu) use ($routeNameOf) {
        $routeName = $routeNameOf($menu);
        return is_string($routeName) && $routeName !== '' && \Illuminate\Support\Facades\Route::has($routeName);
    };

    $canAccessRoute = function ($menu) use ($routeNameOf, $currentRole) {
        $routeName = $routeNameOf($menu);
        if (!is_string($routeName) || $routeName === '') {
            return false;
        }

        return \App\Support\AdminAccess::canAccessRouteName($currentRole, $routeName);
    };

    $shouldShowItem = function ($menu) use (&$shouldShowItem, $isImplemented, $canAccessRoute, $currentRole) {
        if (!is_array($menu)) {
            return false;
        }

        $hasSubmenu = !empty($menu['submenu']) && is_array($menu['submenu']);
        if ($hasSubmenu) {
            foreach ($menu['submenu'] as $subMenu) {
                if ($shouldShowItem($subMenu)) {
                    return true;
                }
            }

            if ($isImplemented($menu) && $canAccessRoute($menu)) {
                return true;
            }

            return $currentRole === 'super_admin';
        }

        if ($isImplemented($menu)) {
            return $canAccessRoute($menu);
        }

        return $currentRole === 'super_admin';
    };

    $resolveRoute = function ($menu) use ($isImplemented, $canAccessRoute) {
        if (!$isImplemented($menu) || !$canAccessRoute($menu)) {
            return 'javascript:void(0)';
        }

        return route($menu['route_name']);
    };

    $groupLabel = function ($key) {
        return ucwords(str_replace('_', ' ', (string) $key));
    };
@endphp

<aside class="dashboard__sidebar sidebar-menu">
    <div class="dashboard__sidebar-area">
        <div class="dashboard__sidebar-header">
            <a href="{{ route('admin.dashboard') }}" class="dashboard__sidebar-logo">
                <img class="img-fluid light-show" src="{{ asset('assets/images/logo_icon/logo.png') }}" alt="NyZen logo">
                <img class="img-fluid dark-show" src="{{ asset('assets/images/logo_icon/logo_dark.png') }}" alt="NyZen logo dark">
            </a>
            <span class="sidebar-menu__close header-dropdown__icon">
                <i class="las la-angle-double-left"></i>
            </span>
        </div>

        <div class="dashboard__sidebar-inner">
            <ul class="dashboard-nav ps-0">
                @foreach ($menus as $group => $groupMenus)
                    @php
                        $visibleMenus = [];
                        if (is_array($groupMenus)) {
                            foreach ($groupMenus as $groupMenu) {
                                if ($shouldShowItem($groupMenu)) {
                                    $visibleMenus[] = $groupMenu;
                                }
                            }
                        }
                    @endphp

                    @if (count($visibleMenus))
                        <li class="dashboard-nav__title">
                            <span class="dashboard-nav__title-text">{{ $groupLabel($group) }}</span>
                        </li>

                        @foreach ($visibleMenus as $menu)
                            @php
                                $hasSubmenu = !empty($menu['submenu']) && is_array($menu['submenu']);
                                $active = $isMenuActive($menu);
                                $implemented = $isImplemented($menu);
                                $accessible = $implemented ? $canAccessRoute($menu) : false;
                                $menuUrl = $resolveRoute($menu);
                                $baseClass = $active ? 'active' : '';
                                $baseClass .= ($implemented && $accessible) ? '' : ' is-disabled';
                            @endphp

                            @if ($hasSubmenu)
                                @php
                                    $visibleSubMenus = [];
                                    foreach ($menu['submenu'] as $subMenu) {
                                        if ($shouldShowItem($subMenu)) {
                                            $visibleSubMenus[] = $subMenu;
                                        }
                                    }
                                @endphp

                                @if (count($visibleSubMenus))
                                    <li class="dashboard-nav__items has-dropdown">
                                        <a href="javascript:void(0)" class="dashboard-nav__link {{ $baseClass }}">
                                            <span class="dashboard-nav__link-icon">
                                                <i class="{{ $menu['icon'] ?? 'las la-circle' }}"></i>
                                            </span>
                                            <span class="dashboard-nav__link-text">
                                                {{ $menu['title'] ?? 'Menu' }}
                                            </span>
                                        </a>
                                        <ul class="dashboard-nav sidebar-submenu">
                                            @foreach ($visibleSubMenus as $subMenu)
                                                @php
                                                    $subImplemented = $isImplemented($subMenu);
                                                    $subAccessible = $subImplemented ? $canAccessRoute($subMenu) : false;
                                                    $subUrl = $resolveRoute($subMenu);
                                                    $subPatterns = $normalizePatterns($subMenu);
                                                    $subActive = false;
                                                    foreach ($subPatterns as $pattern) {
                                                        if (request()->routeIs($pattern)) {
                                                            $subActive = true;
                                                            break;
                                                        }
                                                    }
                                                @endphp
                                                <li class="dashboard-nav__items">
                                                    <a href="{{ $subUrl }}"
                                                        class="dashboard-nav__link {{ $subActive ? 'active' : '' }} {{ ($subImplemented && $subAccessible) ? '' : 'is-disabled' }}">
                                                        <span class="dashboard-nav__link-icon"><i class="las la-dot-circle"></i></span>
                                                        <span class="dashboard-nav__link-text">
                                                            {{ $subMenu['title'] ?? 'Submenu' }}
                                                            @unless ($subImplemented)
                                                                <span class="nav-badge-soon">Soon</span>
                                                            @endunless
                                                        </span>
                                                    </a>
                                                </li>
                                            @endforeach
                                        </ul>
                                    </li>
                                @endif
                            @else
                                <li class="dashboard-nav__items">
                                    <a href="{{ $menuUrl }}" class="dashboard-nav__link {{ $baseClass }}">
                                        <span class="dashboard-nav__link-icon">
                                            <i class="{{ $menu['icon'] ?? 'las la-circle' }}"></i>
                                        </span>
                                        <span class="dashboard-nav__link-text">
                                            {{ $menu['title'] ?? 'Menu' }}
                                            @unless ($implemented)
                                                <span class="nav-badge-soon">Soon</span>
                                            @endunless
                                        </span>
                                    </a>
                                </li>
                            @endif
                        @endforeach
                    @endif
                @endforeach
            </ul>
        </div>
    </div>
</aside>

