@extends('admin.layouts.app')

@section('title', 'Role & Permissions')
@section('page_title', 'Role & Permissions')
@section('page_subtitle')
    <span class="text-muted">Route-level access matrix for admin roles</span>
@endsection

@section('panel')
    <div class="p-3">
        <div class="row g-3 mb-3">
            <div class="col-md-4">
                <div class="custom--card card h-100">
                    <div class="card-body">
                        <div class="text-secondary small">Admin Roles</div>
                        <div class="h4 mb-0">{{ count($roleStats) }}</div>
                    </div>
                </div>
            </div>
            <div class="col-md-4">
                <div class="custom--card card h-100">
                    <div class="card-body">
                        <div class="text-secondary small">Implemented Admin Routes</div>
                        <div class="h4 mb-0">{{ $implementedAdminRoutesCount }}</div>
                    </div>
                </div>
            </div>
            <div class="col-md-4">
                <div class="custom--card card h-100">
                    <div class="card-body">
                        <div class="text-secondary small">Active Admin Users</div>
                        <div class="h4 mb-0">{{ collect($adminCounts)->sum() }}</div>
                    </div>
                </div>
            </div>
        </div>

        <div class="custom--card card">
            <div class="table-responsive">
                <table class="table table--light style--two custom-data-table mb-0">
                    <thead>
                        <tr>
                            <th>Role</th>
                            <th>Users</th>
                            <th>Allowed Patterns</th>
                            <th>Implemented Access</th>
                        </tr>
                    </thead>
                    <tbody>
                        @foreach ($roleStats as $row)
                            <tr>
                                <td>
                                    <span class="badge text-bg-light text-uppercase">
                                        {{ str_replace('_', ' ', $row['role']) }}
                                    </span>
                                </td>
                                <td>{{ (int) ($adminCounts[strtolower($row['role'])] ?? 0) }}</td>
                                <td>
                                    @if (!empty($row['patterns']))
                                        <div class="d-flex flex-wrap gap-1">
                                            @foreach ($row['patterns'] as $pattern)
                                                <span class="badge badge-soft">{{ $pattern }}</span>
                                            @endforeach
                                        </div>
                                    @else
                                        <span class="text-secondary">-</span>
                                    @endif
                                </td>
                                <td>
                                    <div class="small text-secondary mb-1">
                                        {{ $row['implemented_route_count'] }} route(s)
                                    </div>
                                    @if (!empty($row['implemented_routes']))
                                        <div class="d-flex flex-wrap gap-1">
                                            @foreach ($row['implemented_routes'] as $routeName)
                                                <span class="badge text-bg-light">{{ $routeName }}</span>
                                            @endforeach
                                        </div>
                                    @endif
                                </td>
                            </tr>
                        @endforeach
                    </tbody>
                </table>
            </div>
        </div>
    </div>
@endsection

