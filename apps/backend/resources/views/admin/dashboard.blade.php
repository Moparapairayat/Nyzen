@extends('admin.layouts.app')

@section('title', 'Dashboard')
@section('page_title', 'Dashboard')
@section('page_subtitle')
    <span class="text-muted">Live summary of users, KYC, and transaction activity</span>
@endsection

@section('panel')
    <div class="p-3">
        <div class="row g-3 mb-4">
            <div class="col-md-6 col-xl-3">
                <div class="custom--card card h-100">
                    <div class="card-body">
                <div class="text-secondary small">Users</div>
                <div class="h4 mb-0">{{ number_format($stats['users']) }}</div>
                    </div>
                </div>
            </div>
            <div class="col-md-6 col-xl-3">
                <div class="custom--card card h-100">
                    <div class="card-body">
                <div class="text-secondary small">Merchants</div>
                <div class="h4 mb-0">{{ number_format($stats['merchants']) }}</div>
                    </div>
                </div>
            </div>
            <div class="col-md-6 col-xl-3">
                <div class="custom--card card h-100">
                    <div class="card-body">
                <div class="text-secondary small">Active Accounts</div>
                <div class="h4 mb-0">{{ number_format($stats['active_users']) }}</div>
                    </div>
                </div>
            </div>
            <div class="col-md-6 col-xl-3">
                <div class="custom--card card h-100">
                    <div class="card-body">
                <div class="text-secondary small">KYC Pending</div>
                <div class="h4 mb-0">{{ number_format($stats['kyc_pending']) }}</div>
                    </div>
                </div>
            </div>
            <div class="col-md-6 col-xl-3">
                <div class="custom--card card h-100">
                    <div class="card-body">
                <div class="text-secondary small">KYC Approved</div>
                <div class="h4 mb-0">{{ number_format($stats['kyc_approved']) }}</div>
                    </div>
                </div>
            </div>
            <div class="col-md-6 col-xl-3">
                <div class="custom--card card h-100">
                    <div class="card-body">
                <div class="text-secondary small">Today Transactions</div>
                <div class="h4 mb-0">{{ number_format($stats['today_transactions']) }}</div>
                    </div>
                </div>
            </div>
            <div class="col-md-6 col-xl-3">
                <div class="custom--card card h-100">
                    <div class="card-body">
                <div class="text-secondary small">Today Volume</div>
                <div class="h4 mb-0">{{ number_format((float) $stats['today_volume'], 2) }}</div>
                    </div>
                </div>
            </div>
        </div>

        <div class="custom--card card">
            <div class="card-header">
                <h6 class="card-title mb-0">Recent Transactions</h6>
            </div>
            <div class="card-body p-0">
                <div class="table-responsive">
                    <table class="table table--light style--two custom-data-table mb-0">
                        <thead>
                            <tr>
                                <th>Ref</th>
                                <th>User</th>
                                <th>Type</th>
                                <th>Amount</th>
                                <th>Status</th>
                                <th>Date</th>
                            </tr>
                        </thead>
                        <tbody>
                            @forelse ($recentTransactions as $tx)
                                <tr>
                                    <td class="fw-semibold">{{ $tx->tx_ref }}</td>
                                    <td>
                                        {{ $tx->user?->name ?: trim(($tx->user?->firstname ?? '').' '.($tx->user?->lastname ?? '')) ?: 'N/A' }}
                                        <div class="small text-secondary">{{ $tx->user?->email }}</div>
                                    </td>
                                    <td><span class="badge badge--primary text-uppercase">{{ $tx->type }}</span></td>
                                    <td class="fw-semibold">{{ number_format((float) $tx->amount, 2) }} {{ strtoupper((string) $tx->currency) }}</td>
                                    <td><span class="badge badge--dark text-uppercase">{{ $tx->status }}</span></td>
                                    <td>{{ optional($tx->created_at)->format('Y-m-d H:i') }}</td>
                                </tr>
                            @empty
                                <tr>
                                    <td colspan="6" class="text-center text-secondary py-4">No transactions found.</td>
                                </tr>
                            @endforelse
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    </div>
@endsection
