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
                    <div class="col-md-8">
                        <input type="text" name="q" class="form-control" placeholder="Search reference, institution, student, user" value="{{ $filters['q'] }}">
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
                            <th>Reference</th>
                            <th>User</th>
                            <th>Institution</th>
                            <th>Student</th>
                            <th>Fee Type</th>
                            <th>Amount</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        @forelse ($rows as $row)
                            <tr>
                                <td class="fw-semibold">{{ $row->reference }}</td>
                                <td>{{ $row->user?->name ?: trim(($row->user?->firstname ?? '').' '.($row->user?->lastname ?? '')) ?: 'N/A' }}</td>
                                <td>{{ $row->institution_name ?: ($row->institution_id ?: '-') }}</td>
                                <td>
                                    {{ $row->student_name ?: '-' }}
                                    <div class="small text-secondary">{{ $row->student_identifier_last4 ? '***' . $row->student_identifier_last4 : ($row->student_identifier ?: '-') }}</div>
                                </td>
                                <td>{{ $row->fee_type ?: '-' }}</td>
                                <td class="fw-semibold">{{ number_format((float) $row->source_total_debit, 2) }} {{ strtoupper((string) $row->source_currency) }}</td>
                                <td><span class="badge text-bg-light text-uppercase">{{ $row->status ?: '-' }}</span></td>
                            </tr>
                        @empty
                            <tr>
                                <td colspan="7" class="text-center text-secondary py-4">No education payment records found.</td>
                            </tr>
                        @endforelse
                    </tbody>
                </table>
            </div>
        </div>

        @include('admin.operations.partials.pagination', ['paginator' => $rows])
    </div>
@endsection

