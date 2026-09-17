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
                    <div class="col-md-6">
                        <input type="text" name="q" class="form-control"
                            placeholder="Search intent, reference, user" value="{{ $filters['q'] }}">
                    </div>
                    <div class="col-md-3">
                        <input type="text" name="method" class="form-control" placeholder="Method code"
                            value="{{ $filters['method'] }}">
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
                            <th>Intent ID</th>
                            <th>User</th>
                            <th>Method</th>
                            <th>Amount</th>
                            <th>Status</th>
                            <th>Provider Ref</th>
                            <th>Created</th>
                        </tr>
                    </thead>
                    <tbody>
                        @forelse ($rows as $row)
                            <tr>
                                <td class="fw-semibold">{{ $row->intent_id }}</td>
                                <td>
                                    {{ $row->user?->name ?: trim(($row->user?->firstname ?? '').' '.($row->user?->lastname ?? '')) ?: 'N/A' }}
                                    <div class="small text-secondary">{{ $row->user?->email ?: $row->user?->phone ?: '-' }}</div>
                                </td>
                                <td><span class="badge text-bg-light">{{ $row->method_code ?: '-' }}</span></td>
                                <td class="fw-semibold">{{ number_format((float) $row->amount, 2) }} {{ strtoupper((string) $row->currency) }}</td>
                                <td><span class="badge text-bg-light text-uppercase">{{ $row->status ?: '-' }}</span></td>
                                <td>{{ $row->provider_reference ?: '-' }}</td>
                                <td>{{ optional($row->created_at)->format('Y-m-d H:i') }}</td>
                            </tr>
                        @empty
                            <tr>
                                <td colspan="7" class="text-center text-secondary py-4">No add money records found.</td>
                            </tr>
                        @endforelse
                    </tbody>
                </table>
            </div>
        </div>

        @include('admin.operations.partials.pagination', ['paginator' => $rows])
    </div>
@endsection

