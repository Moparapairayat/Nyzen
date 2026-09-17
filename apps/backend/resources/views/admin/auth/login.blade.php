@extends('admin.layouts.guest')
@section('title', 'Admin Login')
@section('panel')
    <div class="account__card">
        <div class="account__logo">
            <img src="{{ asset('assets/images/logo_icon/logo.png') }}" class="light-show" alt="NyZen logo">
            <img src="{{ asset('assets/images/logo_icon/logo_dark.png') }}" class="dark-show" alt="NyZen logo dark">
        </div>
        <h2 class="account__title">Welcome Back</h2>
        <p class="account__desc">Please sign in to access the NyZen admin console.</p>
        <form method="POST" action="{{ route('admin.login.submit') }}" class="account__form">
            @csrf
            <div class="form-group">
                <label for="identifier" class="form--label">Email or Username</label>
                <input id="identifier" type="text" class="form--control h-48 @error('identifier') is-invalid @enderror"
                    value="{{ old('identifier') }}" name="identifier" required autofocus
                    placeholder="admin@nyzen.space or @admin">
                @error('identifier')
                    <small class="text-danger mt-1 d-block">{{ $message }}</small>
                @enderror
            </div>
            <div class="form-group">
                <label for="password" class="form--label">Password</label>
                <div class="position-relative">
                    <input id="password" name="password" required type="password"
                        class="form--control h-48 @error('password') is-invalid @enderror">
                    <span class="password-show-hide fas toggle-password fa-eye-slash" id="#password"></span>
                </div>
                @error('password')
                    <small class="text-danger mt-1 d-block">{{ $message }}</small>
                @enderror
            </div>
            <div class="form-group">
                <label class="form-check-label d-flex align-items-center gap-2">
                    <input class="form-check-input mt-0" type="checkbox" value="1" name="remember" @checked(old('remember'))>
                    <span class="text-muted">Keep me signed in</span>
                </label>
            </div>
            <div class="form-group">
                <button type="submit" class="btn btn--primary w-100 h-48 mb-2 fs-16">
                    <i class="fa-solid fa-arrow-right-to-bracket me-1"></i> Sign in
                </button>
            </div>
        </form>
    </div>
@endsection
