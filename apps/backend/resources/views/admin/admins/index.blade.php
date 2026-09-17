@extends('admin.layouts.app')

@section('title', 'Manage Admin')
@section('page_title', 'Manage Admin')
@section('page_subtitle')
    <span class="text-muted">Admin users and access role control</span>
@endsection

@section('panel')
    <div class="p-3">
        <div class="custom--card card mb-3">
            <div class="card-body">
                <form method="GET" class="row g-2">
                    <div class="col-md-6">
                        <input type="text" name="q" class="form-control"
                            placeholder="Search admin name, username, email, phone" value="{{ $filters['q'] }}">
                    </div>
                    <div class="col-md-3">
                        <select name="role" class="form-select">
                            <option value="">All admin roles</option>
                            @foreach ($roles as $role)
                                <option value="{{ $role }}" @selected($filters['role'] === $role)>{{ ucfirst(str_replace('_', ' ', $role)) }}</option>
                            @endforeach
                        </select>
                    </div>
                    <div class="col-md-3 d-grid">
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
                        @forelse ($admins as $admin)
                            <tr>
                                <td>{{ $admin->id }}</td>
                                <td>
                                    {{ $admin->name ?: trim(($admin->firstname ?? '').' '.($admin->lastname ?? '')) ?: 'N/A' }}
                                </td>
                                <td>{{ $admin->username ? '@'.$admin->username : '-' }}</td>
                                <td>
                                    <div>{{ $admin->email ?: '-' }}</div>
                                    <div class="small text-secondary">{{ $admin->phone ?: '-' }}</div>
                                </td>
                                <td>
                                    @if ($isSuperAdmin)
                                        <form method="POST" action="{{ route('admin.admins.role.update', $admin->id) }}"
                                            class="d-flex gap-2 align-items-center">
                                            @csrf
                                            @method('PATCH')
                                            <select name="role" class="form-select form-select-sm" style="min-width: 160px">
                                                @foreach ($roles as $role)
                                                    <option value="{{ $role }}" @selected(strtolower((string) $admin->role) === $role)>
                                                        {{ ucfirst(str_replace('_', ' ', $role)) }}
                                                    </option>
                                                @endforeach
                                            </select>
                                            <button class="btn btn-outline-primary btn-sm" type="submit">Save</button>
                                        </form>
                                    @else
                                        <span class="badge text-bg-light text-uppercase">{{ $admin->role ?: 'admin' }}</span>
                                    @endif
                                </td>
                                <td><span class="badge text-bg-light text-uppercase">{{ $admin->account_status ?: 'active' }}</span></td>
                                <td>{{ optional($admin->created_at)->format('Y-m-d H:i') }}</td>
                            </tr>
                        @empty
                            <tr>
                                <td colspan="7" class="text-center text-secondary py-4">No admin users found.</td>
                            </tr>
                        @endforelse
                    </tbody>
                </table>
            </div>
        </div>

        <div class="mt-3 d-flex justify-content-between align-items-center">
            <div class="text-secondary small">
                Showing {{ $admins->firstItem() ?? 0 }} - {{ $admins->lastItem() ?? 0 }} of {{ $admins->total() }}
            </div>
            <div class="d-flex gap-2">
                @if ($admins->onFirstPage())
                    <button class="btn btn-outline-secondary btn-sm" disabled>Previous</button>
                @else
                    <a class="btn btn-outline-secondary btn-sm" href="{{ $admins->previousPageUrl() }}">Previous</a>
                @endif

                @if ($admins->hasMorePages())
                    <a class="btn btn-outline-secondary btn-sm" href="{{ $admins->nextPageUrl() }}">Next</a>
                @else
                    <button class="btn btn-outline-secondary btn-sm" disabled>Next</button>
                @endif
            </div>
        </div>
    </div>
@endsection

