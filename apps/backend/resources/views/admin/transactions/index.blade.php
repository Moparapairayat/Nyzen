@extends('admin.layouts.app')

@section('title', 'Transactions')
@section('page_title', 'Transactions')
@section('page_subtitle')
    <span class="text-muted">Ledger activity and payment operations</span>
@endsection

@section('panel')
    <div class="p-3">
        <div class="custom--card card mb-3">
            <div class="card-body">
                <form method="GET" class="row g-2">
            <div class="col-md-4">
                <input type="text" name="q" class="form-control" placeholder="Search ref, description, user" value="{{ $filters['q'] }}">
            </div>
            <div class="col-md-2">
                <input type="text" name="type" class="form-control" placeholder="Type" value="{{ $filters['type'] }}">
            </div>
            <div class="col-md-2">
                <input type="text" name="status" class="form-control" placeholder="Status" value="{{ $filters['status'] }}">
            </div>
            <div class="col-md-2">
                <input type="text" name="currency" class="form-control" placeholder="Currency" value="{{ $filters['currency'] }}">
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
                        <th>Ref</th>
                        <th>User</th>
                        <th>Type</th>
                        <th>Direction</th>
                        <th>Amount</th>
                        <th>Fee</th>
                        <th>Status</th>
                        <th>Date</th>
                    </tr>
                </thead>
                <tbody>
                    @forelse ($transactions as $tx)
                        <tr>
                            <td class="fw-semibold">{{ $tx->tx_ref }}</td>
                            <td>
                                {{ $tx->user?->name ?: trim(($tx->user?->firstname ?? '').' '.($tx->user?->lastname ?? '')) ?: 'N/A' }}
                                <div class="small text-secondary">{{ $tx->user?->email ?: $tx->user?->phone ?: '-' }}</div>
                            </td>
                            <td><span class="badge badge-soft text-uppercase">{{ $tx->type }}</span></td>
                            <td class="text-uppercase">{{ $tx->direction }}</td>
                            <td class="fw-semibold">{{ number_format((float) $tx->amount, 2) }} {{ strtoupper((string) $tx->currency) }}</td>
                            <td>{{ number_format((float) $tx->fee, 2) }}</td>
                            <td><span class="badge text-bg-light text-uppercase">{{ $tx->status }}</span></td>
                            <td>{{ optional($tx->created_at)->format('Y-m-d H:i') }}</td>
                        </tr>
                    @empty
                        <tr>
                            <td colspan="8" class="text-center text-secondary py-4">No transactions found.</td>
                        </tr>
                    @endforelse
                </tbody>
                </table>
            </div>
        </div>

        <div class="mt-3 d-flex justify-content-between align-items-center">
            <div class="text-secondary small">
                Showing {{ $transactions->firstItem() ?? 0 }} - {{ $transactions->lastItem() ?? 0 }} of {{ $transactions->total() }}
            </div>
            <div class="d-flex gap-2">
                @if ($transactions->onFirstPage())
                    <button class="btn btn-outline-secondary btn-sm" disabled>Previous</button>
                @else
                    <a class="btn btn-outline-secondary btn-sm" href="{{ $transactions->previousPageUrl() }}">Previous</a>
                @endif

                @if ($transactions->hasMorePages())
                    <a class="btn btn-outline-secondary btn-sm" href="{{ $transactions->nextPageUrl() }}">Next</a>
                @else
                    <button class="btn btn-outline-secondary btn-sm" disabled>Next</button>
                @endif
            </div>
        </div>
    </div>
@endsection
