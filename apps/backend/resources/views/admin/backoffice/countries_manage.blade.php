@extends('admin.layouts.app')

@section('title', $title)
@section('page_title', $title)
@section('page_subtitle')
    <span class="text-muted">{{ $subtitle }}</span>
@endsection

@section('panel')
    <div class="p-3">
        @if ($errors->any())
            <div class="alert alert-danger">
                <ul class="mb-0 ps-3">
                    @foreach ($errors->all() as $error)
                        <li>{{ $error }}</li>
                    @endforeach
                </ul>
            </div>
        @endif

        <div class="custom--card card mb-3">
            <div class="card-body">
                <form method="GET" class="row g-2">
                    <div class="col-md-6">
                        <input type="text" name="q" class="form-control" placeholder="Search country, code, dial code"
                            value="{{ $filters['q'] ?? '' }}">
                    </div>
                    <div class="col-md-3">
                        <select name="status" class="form-select">
                            <option value="">All statuses</option>
                            <option value="active" @selected(($filters['status'] ?? '') === 'active')>Active</option>
                            <option value="inactive" @selected(($filters['status'] ?? '') === 'inactive')>Inactive</option>
                        </select>
                    </div>
                    <div class="col-md-3 d-grid">
                        <button type="submit" class="btn btn-primary">Filter</button>
                    </div>
                </form>
            </div>
        </div>

        <div class="custom--card card">
            <div class="table-responsive">
                <table class="table table--light style--two custom-data-table mb-0">
                    <thead>
                        <tr>
                            <th>Name</th>
                            <th>Code</th>
                            <th>Dial</th>
                            <th>Digits</th>
                            <th>Sort</th>
                            <th>Status</th>
                            <th>Action</th>
                        </tr>
                    </thead>
                    <tbody>
                        @forelse ($rows as $country)
                            @php($formId = 'country-form-'.$country->id)
                            <tr>
                                <td>{{ $country->name }}</td>
                                <td>{{ strtoupper((string) $country->code) }}</td>
                                <td>{{ $country->dial_code ?: '-' }}</td>
                                <td>
                                    <input type="number" min="4" max="15" name="mobile_number_digit"
                                        form="{{ $formId }}"
                                        value="{{ (int) ($country->mobile_number_digit ?? 0) ?: '' }}"
                                        class="form-control form-control-sm" style="max-width: 90px;">
                                </td>
                                <td>
                                    <input type="number" min="0" max="999999" name="sort_order"
                                        form="{{ $formId }}"
                                        value="{{ (int) $country->sort_order }}"
                                        class="form-control form-control-sm" style="max-width: 110px;">
                                </td>
                                <td>
                                    <div class="form-check form-switch m-0">
                                        <input class="form-check-input" type="checkbox" name="is_active" value="1"
                                            form="{{ $formId }}"
                                            @checked((bool) $country->is_active)>
                                    </div>
                                </td>
                                <td>
                                    <form id="{{ $formId }}" method="POST" action="{{ route('admin.country.update', $country->id) }}">
                                        @csrf
                                        @method('PATCH')
                                    </form>
                                    <button type="submit" form="{{ $formId }}" class="btn btn-outline-primary btn-sm">Save</button>
                                </td>
                            </tr>
                        @empty
                            <tr>
                                <td colspan="7" class="text-center text-secondary py-4">No countries found.</td>
                            </tr>
                        @endforelse
                    </tbody>
                </table>
            </div>
        </div>

        <div class="mt-3 d-flex justify-content-between align-items-center">
            <div class="text-secondary small">
                Showing {{ $rows->firstItem() ?? 0 }} - {{ $rows->lastItem() ?? 0 }} of {{ $rows->total() }}
            </div>
            <div class="d-flex gap-2">
                @if ($rows->onFirstPage())
                    <button class="btn btn-outline-secondary btn-sm" disabled>Previous</button>
                @else
                    <a class="btn btn-outline-secondary btn-sm" href="{{ $rows->previousPageUrl() }}">Previous</a>
                @endif

                @if ($rows->hasMorePages())
                    <a class="btn btn-outline-secondary btn-sm" href="{{ $rows->nextPageUrl() }}">Next</a>
                @else
                    <button class="btn btn-outline-secondary btn-sm" disabled>Next</button>
                @endif
            </div>
        </div>
    </div>
@endsection
