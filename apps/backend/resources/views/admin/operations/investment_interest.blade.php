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
                        <input type="text" name="q" class="form-control" placeholder="Search event, reference, user" value="{{ $filters['q'] }}">
                    </div>
                    <div class="col-md-2">
                        <input type="text" name="type" class="form-control" placeholder="Event type" value="{{ $filters['type'] }}">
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
                            <th>Event</th>
                            <th>User</th>
                            <th>Position</th>
                            <th>Amount</th>
                            <th>Reference</th>
                            <th>Occurred</th>
                        </tr>
                    </thead>
                    <tbody>
                        @forelse ($rows as $row)
                            <tr>
                                <td>
                                    {{ $row->title ?: '-' }}
                                    <div class="small text-secondary">{{ $row->event_type ?: '-' }}</div>
                                </td>
                                <td>
                                    {{ $row->user?->name ?: trim(($row->user?->firstname ?? '').' '.($row->user?->lastname ?? '')) ?: 'N/A' }}
                                </td>
                                <td>{{ $row->investmentPosition?->reference ?: '-' }}</td>
                                <td>
                                    @if (!is_null($row->amount_bdt))
                                        {{ number_format((float) $row->amount_bdt, 2) }} BDT
                                    @else
                                        -
                                    @endif
                                </td>
                                <td>{{ $row->related_reference ?: '-' }}</td>
                                <td>{{ optional($row->occurred_at ?: $row->created_at)->format('Y-m-d H:i') }}</td>
                            </tr>
                        @empty
                            <tr>
                                <td colspan="6" class="text-center text-secondary py-4">No interest events found.</td>
                            </tr>
                        @endforelse
                    </tbody>
                </table>
            </div>
        </div>

        @include('admin.operations.partials.pagination', ['paginator' => $rows])
    </div>
@endsection

