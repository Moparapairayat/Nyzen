@extends('admin.layouts.app')

@section('title', 'Users')
@section('page_title', 'Users')
@section('page_subtitle')
    <span class="text-muted">Search and monitor user accounts</span>
@endsection

@section('panel')
    <div class="p-3">
        <div class="custom--card card mb-3">
            <div class="card-body">
                <form method="GET" class="row g-2">
            <div class="col-md-5">
                <input type="text" name="q" class="form-control" placeholder="Search name, username, email, phone" value="{{ $filters['q'] }}">
            </div>
            <div class="col-md-3">
                <select name="role" class="form-select">
                    <option value="">All roles</option>
                    @foreach (['user', 'merchant', 'admin', 'super_admin'] as $role)
                        <option value="{{ $role }}" @selected($filters['role'] === $role)>{{ ucfirst(str_replace('_', ' ', $role)) }}</option>
                    @endforeach
                </select>
            </div>
            <div class="col-md-2">
                <select name="status" class="form-select">
                    <option value="">All status</option>
                    @foreach (['active', 'pending', 'suspended', 'blocked'] as $status)
                        <option value="{{ $status }}" @selected($filters['status'] === $status)>{{ ucfirst($status) }}</option>
                    @endforeach
                </select>
            </div>
            <div class="col-md-2 d-grid">
                <button class="btn btn-primary" type="submit">Filter</button>
            </div>
                </form>
            </div>
        </div>

        <div class="custom--card card">
            <div class="table-responsive">
                <table class="table table--light style--two custom-data-table mb-0">
                <thead>
                    <tr>
                        <th>ID</th>
                        <th>Name</th>
                        <th>Username</th>
                        <th>Contact</th>
                        <th>Role</th>
                        <th>Status</th>
                        <th>Joined</th>
                    </tr>
                </thead>
                <tbody>
                    @forelse ($users as $user)
                        <tr>
                            <td>{{ $user->id }}</td>
                            <td>
                                {{ $user->name ?: trim(($user->firstname ?? '').' '.($user->lastname ?? '')) ?: 'N/A' }}
                            </td>
                            <td>{{ $user->username ? '@'.$user->username : '-' }}</td>
                            <td>
                                <div>{{ $user->email ?: '-' }}</div>
                                <div class="small text-secondary">{{ $user->phone ?: '-' }}</div>
                            </td>
                            <td><span class="badge badge-soft text-uppercase">{{ $user->role ?: 'user' }}</span></td>
                            <td><span class="badge text-bg-light text-uppercase">{{ $user->account_status ?: 'active' }}</span></td>
                            <td>{{ optional($user->created_at)->format('Y-m-d H:i') }}</td>
                        </tr>
                    @empty
                        <tr>
                            <td colspan="7" class="text-center text-secondary py-4">No users found.</td>
                        </tr>
                    @endforelse
                </tbody>
                </table>
            </div>
        </div>

        <div class="mt-3 d-flex justify-content-between align-items-center">
            <div class="text-secondary small">
                Showing {{ $users->firstItem() ?? 0 }} - {{ $users->lastItem() ?? 0 }} of {{ $users->total() }}
            </div>
            <div class="d-flex gap-2">
                @if ($users->onFirstPage())
                    <button class="btn btn-outline-secondary btn-sm" disabled>Previous</button>
                @else
                    <a class="btn btn-outline-secondary btn-sm" href="{{ $users->previousPageUrl() }}">Previous</a>
                @endif

                @if ($users->hasMorePages())
                    <a class="btn btn-outline-secondary btn-sm" href="{{ $users->nextPageUrl() }}">Next</a>
                @else
                    <button class="btn btn-outline-secondary btn-sm" disabled>Next</button>
                @endif
            </div>
        </div>
    </div>
@endsection
