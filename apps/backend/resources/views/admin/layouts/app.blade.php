@extends('admin.layouts.master')
@section('content')
    <main class="dashboard">
        @include('admin.partials.sidebar')
        <section class="dashboard__area">
            <div class="container-fluid">
                @include('admin.partials.topbar')
                <div class="dashboard__area-header flex-wrap gap-2">
                    <h3 class="page-title">@yield('page_title', 'Dashboard')</h3>
                    <div class="breadcrumb-plugins">
                        @yield('page_subtitle')
                    </div>
                </div>
                <div class="dashboard__area-inner p-0">
                    @if (session('status'))
                        <div class="alert alert-success m-3">{{ session('status') }}</div>
                    @endif
                    @yield('panel')
                </div>
            </div>
        </section>
    </main>
@endsection
