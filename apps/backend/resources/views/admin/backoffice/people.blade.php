@extends('admin.layouts.app')

@section('title', $title)
@section('page_title', $title)
@section('page_subtitle')
    <span class="text-muted">{{ $subtitle }}</span>
@endsection

@section('panel')
    <div class="p-3">
        <div class="custom--card card mb-3">
            <div class="card-body">
                <form method="GET" class="row g-2">
                    <div class="col-md-10">
                        <input type="text" name="q" class="form-control" placeholder="Search name, username, email, phone" value="{{ $filters['q'] ?? '' }}">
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
                            <th>Wallet</th>
                            <th>Last Login</th>
                        </tr>
                    </thead>
                    <tbody>
                        @forelse ($rows as $row)
                            <tr>
                                <td>{{ $row->id }}</td>
                                <td>{{ $row->name ?: trim(($row->firstname ?? '').' '.($row->lastname ?? '')) ?: 'N/A' }}</td>
                                <td>{{ $row->username ? '@'.$row->username : '-' }}</td>
                                <td>
                                    <div>{{ $row->email ?: '-' }}</div>
                                    <div class="small text-secondary">{{ $row->phone ?: '-' }}</div>
                                </td>
                                <td class="text-uppercase">{{ $row->role ?: 'user' }}</td>
                                <td class="text-uppercase">{{ $row->account_status ?: 'active' }}</td>
                                <td>{{ number_format((float) optional($row->wallet)->balance, 2) }} {{ strtoupper((string) optional($row->wallet)->currency ?: 'USD') }}</td>
                                <td>{{ optional($row->last_login_at)->format('Y-m-d H:i') ?: '-' }}</td>
                            </tr>
                        @empty
                            <tr>
                                <td colspan="8" class="text-center text-secondary py-4">No records found.</td>
                            </tr>
                        @endforelse
                    </tbody>
                </table>
            </div>
        </div>

        @include('admin.operations.partials.pagination', ['paginator' => $rows])
    </div>
@endsection

