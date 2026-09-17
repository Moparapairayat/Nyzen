@extends('admin.layouts.app')

@section('title', 'KYC Submissions')
@section('page_title', 'KYC Submissions')
@section('page_subtitle')
    <span class="text-muted">Track KYC verification lifecycle</span>
@endsection

@section('panel')
    <div class="p-3">
        <div class="custom--card card mb-3">
            <div class="card-body">
                <form method="GET" class="row g-2">
            <div class="col-md-5">
                <input type="text" name="q" class="form-control" placeholder="Search user, session, reference" value="{{ $filters['q'] }}">
            </div>
            <div class="col-md-3">
                <input type="text" name="provider" class="form-control" placeholder="Provider (didit)" value="{{ $filters['provider'] }}">
            </div>
            <div class="col-md-2">
                <input type="text" name="status" class="form-control" placeholder="Status" value="{{ $filters['status'] }}">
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
                        <th>User</th>
                        <th>Provider</th>
                        <th>Status</th>
                        <th>Risk</th>
                        <th>Submitted</th>
                        <th>Reviewed</th>
                    </tr>
                </thead>
                <tbody>
                    @forelse ($submissions as $submission)
                        <tr>
                            <td>{{ $submission->id }}</td>
                            <td>
                                {{ $submission->user?->name ?: trim(($submission->user?->firstname ?? '').' '.($submission->user?->lastname ?? '')) ?: 'N/A' }}
                                <div class="small text-secondary">{{ $submission->user?->email ?: $submission->user?->phone ?: '-' }}</div>
                            </td>
                            <td>
                                <div>{{ strtoupper((string) ($submission->provider ?: '-')) }}</div>
                                <div class="small text-secondary">{{ $submission->provider_reference_id ?: $submission->provider_session_id ?: '-' }}</div>
                            </td>
                            <td><span class="badge text-bg-light text-uppercase">{{ $submission->status ?: 'unknown' }}</span></td>
                            <td>
                                <div>{{ $submission->risk_level ?: '-' }}</div>
                                <div class="small text-secondary">Score: {{ $submission->risk_score ?? '-' }}</div>
                            </td>
                            <td>{{ optional($submission->submitted_at)->format('Y-m-d H:i') ?: '-' }}</td>
                            <td>{{ optional($submission->reviewed_at)->format('Y-m-d H:i') ?: '-' }}</td>
                        </tr>
                    @empty
                        <tr>
                            <td colspan="7" class="text-center text-secondary py-4">No submissions found.</td>
                        </tr>
                    @endforelse
                </tbody>
                </table>
            </div>
        </div>

        <div class="mt-3 d-flex justify-content-between align-items-center">
            <div class="text-secondary small">
                Showing {{ $submissions->firstItem() ?? 0 }} - {{ $submissions->lastItem() ?? 0 }} of {{ $submissions->total() }}
            </div>
            <div class="d-flex gap-2">
                @if ($submissions->onFirstPage())
                    <button class="btn btn-outline-secondary btn-sm" disabled>Previous</button>
                @else
                    <a class="btn btn-outline-secondary btn-sm" href="{{ $submissions->previousPageUrl() }}">Previous</a>
                @endif

                @if ($submissions->hasMorePages())
                    <a class="btn btn-outline-secondary btn-sm" href="{{ $submissions->nextPageUrl() }}">Next</a>
                @else
                    <button class="btn btn-outline-secondary btn-sm" disabled>Next</button>
                @endif
            </div>
        </div>
    </div>
@endsection
