@php
    $adminUser = auth()->user();
@endphp

<header class="dashboard__header">
    <div class="dashboard__header-left">
        <span class="breadcrumb-icon navigation-bar"><i class="fa-solid fa-bars"></i></span>
        <div class="header-search__input d-none d-md-flex">
            <label for="desktop-search-input" class="header-search__icon">
                <i class="las la-search"></i>
            </label>
            <label for="desktop-search-input">
                <input type="search" id="desktop-search-input" placeholder="Search menu..."
                    class="desktop-search header-search-filed" autocomplete="off">
            </label>
        </div>
    </div>
    <div class="dashboard-info flex-align gap-sm-2 gap-1">
        <div class="header-dropdown">
            <button class="dropdown-toggle header-dropdown__icon" type="button" id="switch-theme" data-bs-toggle="tooltip"
                title="Theme">
                <span class="dark-show"><i class="las la-moon"></i></span>
                <span class="light-show"><i class="las la-sun"></i></span>
            </button>
        </div>
        <div class="dashboard-header-user">
            <button class="header-dropdown__icon" data-bs-toggle="dropdown" aria-expanded="false">
                <span data-bs-toggle="tooltip" title="Profile">
                    <i class="las la-user"></i>
                </span>
            </button>
            <div class="dropdown-menu dropdown-menu-end user__area">
                <div class="user__header">
                    <div class="user__info">
                        <div class="user__thumb">
                            <img src="{{ asset('assets/images/logo_icon/logo.png') }}" alt="profile">
                        </div>
                        <div class="user__details">
                            <h6 class="user__name">{{ $adminUser?->name ?: $adminUser?->email }}</h6>
                            <p class="user__roll">{{ strtoupper((string) ($adminUser?->role ?: 'admin')) }}</p>
                        </div>
                    </div>
                </div>
                <div class="user__footer">
                    <form method="POST" action="{{ route('admin.logout') }}">
                        @csrf
                        <button type="submit" class="btn btn--danger">
                            <span class="btn--icon"><i class="fas fa-sign-out text--danger"></i></span>
                            Logout
                        </button>
                    </form>
                </div>
            </div>
        </div>
    </div>
</header>
