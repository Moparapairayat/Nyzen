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
                        <input type="text" name="q" class="form-control" placeholder="Search title, merchant, offer code, category"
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
                        <button class="btn btn-primary" type="submit">Filter</button>
                    </div>
                </form>
            </div>
        </div>

        <div class="custom--card card mb-3">
            <div class="card-header"><h6 class="mb-0">Create Offer</h6></div>
            <div class="card-body">
                <form method="POST" action="{{ route('admin.promotion.offer.store') }}" class="row g-2">
                    @csrf
                    <div class="col-md-2"><input class="form-control" name="title" placeholder="Title" required></div>
                    <div class="col-md-2"><input class="form-control" name="merchant_name" placeholder="Merchant"></div>
                    <div class="col-md-1">
                        <select class="form-select" name="discount_type">
                            <option value="percent">Percent</option>
                            <option value="fixed">Fixed</option>
                        </select>
                    </div>
                    <div class="col-md-1"><input class="form-control" name="discount" type="number" step="0.01" placeholder="10" required></div>
                    <div class="col-md-2"><input class="form-control" name="discount_text" placeholder="10% Cashback"></div>
                    <div class="col-md-1"><input class="form-control" name="category" placeholder="Category"></div>
                    <div class="col-md-1"><input class="form-control" name="badge" placeholder="Badge"></div>
                    <div class="col-md-1"><input class="form-control" name="color" placeholder="#8E44FF" value="#8E44FF" required></div>
                    <div class="col-md-1"><input class="form-control" name="sort_order" type="number" min="0" value="1" required></div>

                    <div class="col-md-2"><input class="form-control" name="offer_code" placeholder="Offer code"></div>
                    <div class="col-md-2"><input class="form-control" name="min_spend_amount" type="number" step="0.01" placeholder="Min spend"></div>
                    <div class="col-md-1"><input class="form-control" name="min_spend_currency" placeholder="USD"></div>
                    <div class="col-md-2"><input class="form-control" name="max_discount" type="number" step="0.01" placeholder="Max discount"></div>
                    <div class="col-md-2"><input class="form-control" name="usage_limit_per_user" type="number" min="0" placeholder="User limit"></div>
                    <div class="col-md-3"><input class="form-control" name="starts_at" type="datetime-local"></div>
                    <div class="col-md-3"><input class="form-control" name="ends_at" type="datetime-local"></div>
                    <div class="col-md-6"><textarea class="form-control" name="description" rows="2" placeholder="Description"></textarea></div>

                    <div class="col-md-2">
                        <div class="form-check form-switch mt-2">
                            <input class="form-check-input" type="checkbox" name="is_active" value="1" checked>
                            <label class="form-check-label">Active</label>
                        </div>
                    </div>
                    <div class="col-md-2">
                        <div class="form-check form-switch mt-2">
                            <input class="form-check-input" type="checkbox" name="is_featured" value="1">
                            <label class="form-check-label">Featured</label>
                        </div>
                    </div>
                    <div class="col-md-2">
                        <div class="form-check form-switch mt-2">
                            <input class="form-check-input" type="checkbox" name="claim_required" value="1">
                            <label class="form-check-label">Claim Required</label>
                        </div>
                    </div>
                    <div class="col-md-2 d-grid">
                        <button class="btn btn-primary" type="submit">Create</button>
                    </div>
                </form>
            </div>
        </div>

        <div class="custom--card card">
            <div class="table-responsive">
                <table class="table table--light style--two custom-data-table mb-0">
                    <thead>
                        <tr>
                            <th>Offer</th>
                            <th>Discount</th>
                            <th>Category</th>
                            <th>Status</th>
                            <th>Period</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        @forelse ($rows as $row)
                            @php($formId = 'offer-form-'.$row->id)
                            <tr>
                                <td>
                                    <div class="fw-semibold">{{ $row->title }}</div>
                                    <div class="small text-secondary">{{ $row->merchant_name ?: '-' }} | {{ $row->offer_code ?: '-' }}</div>
                                </td>
                                <td>{{ $row->discount_text ?: (number_format((float) $row->discount, 2) . ($row->discount_type === 'fixed' ? '' : '%')) }}</td>
                                <td>{{ $row->category ?: '-' }}</td>
                                <td>
                                    <span class="badge text-bg-light text-uppercase">{{ $row->is_active ? 'active' : 'inactive' }}</span>
                                    @if($row->is_featured)
                                        <span class="badge text-bg-info text-uppercase">featured</span>
                                    @endif
                                </td>
                                <td>
                                    <div>{{ optional($row->starts_at)->format('Y-m-d H:i') ?: '-' }}</div>
                                    <div class="small text-secondary">{{ optional($row->ends_at)->format('Y-m-d H:i') ?: '-' }}</div>
                                </td>
                                <td class="d-flex gap-2">
                                    <button type="button" class="btn btn-outline-primary btn-sm" data-bs-toggle="collapse" data-bs-target="#{{ $formId }}-collapse">Edit</button>
                                    <form method="POST" action="{{ route('admin.promotion.offer.delete', $row->id) }}" onsubmit="return confirm('Delete this offer?')">
                                        @csrf
                                        @method('DELETE')
                                        <button type="submit" class="btn btn-outline-danger btn-sm">Delete</button>
                                    </form>
                                </td>
                            </tr>
                            <tr class="collapse" id="{{ $formId }}-collapse">
                                <td colspan="6">
                                    <form method="POST" action="{{ route('admin.promotion.offer.update', $row->id) }}" class="row g-2 p-2 border rounded">
                                        @csrf
                                        @method('PATCH')
                                        <div class="col-md-2"><input class="form-control form-control-sm" name="title" value="{{ $row->title }}" required></div>
                                        <div class="col-md-2"><input class="form-control form-control-sm" name="merchant_name" value="{{ $row->merchant_name }}"></div>
                                        <div class="col-md-1">
                                            <select class="form-select form-select-sm" name="discount_type">
                                                <option value="percent" @selected($row->discount_type === 'percent')>Percent</option>
                                                <option value="fixed" @selected($row->discount_type === 'fixed')>Fixed</option>
                                            </select>
                                        </div>
                                        <div class="col-md-1"><input class="form-control form-control-sm" name="discount" type="number" step="0.01" value="{{ (float) $row->discount }}" required></div>
                                        <div class="col-md-2"><input class="form-control form-control-sm" name="discount_text" value="{{ $row->discount_text }}"></div>
                                        <div class="col-md-1"><input class="form-control form-control-sm" name="category" value="{{ $row->category }}"></div>
                                        <div class="col-md-1"><input class="form-control form-control-sm" name="badge" value="{{ $row->badge }}"></div>
                                        <div class="col-md-1"><input class="form-control form-control-sm" name="color" value="{{ strtoupper((string) $row->color) }}" required></div>
                                        <div class="col-md-1"><input class="form-control form-control-sm" name="sort_order" type="number" min="0" value="{{ $row->sort_order }}" required></div>

                                        <div class="col-md-2"><input class="form-control form-control-sm" name="offer_code" value="{{ $row->offer_code }}"></div>
                                        <div class="col-md-2"><input class="form-control form-control-sm" name="min_spend_amount" type="number" step="0.01" value="{{ $row->min_spend_amount }}"></div>
                                        <div class="col-md-1"><input class="form-control form-control-sm" name="min_spend_currency" value="{{ strtoupper((string) $row->min_spend_currency) }}"></div>
                                        <div class="col-md-2"><input class="form-control form-control-sm" name="max_discount" type="number" step="0.01" value="{{ $row->max_discount }}"></div>
                                        <div class="col-md-2"><input class="form-control form-control-sm" name="usage_limit_per_user" type="number" min="0" value="{{ $row->usage_limit_per_user }}"></div>
                                        <div class="col-md-3"><input class="form-control form-control-sm" name="starts_at" type="datetime-local" value="{{ optional($row->starts_at)->format('Y-m-d\\TH:i') }}"></div>
                                        <div class="col-md-3"><input class="form-control form-control-sm" name="ends_at" type="datetime-local" value="{{ optional($row->ends_at)->format('Y-m-d\\TH:i') }}"></div>
                                        <div class="col-md-6"><textarea class="form-control form-control-sm" name="description" rows="2">{{ $row->description }}</textarea></div>

                                        <div class="col-md-2">
                                            <div class="form-check form-switch mt-2">
                                                <input class="form-check-input" type="checkbox" name="is_active" value="1" @checked((bool) $row->is_active)>
                                                <label class="form-check-label">Active</label>
                                            </div>
                                        </div>
                                        <div class="col-md-2">
                                            <div class="form-check form-switch mt-2">
                                                <input class="form-check-input" type="checkbox" name="is_featured" value="1" @checked((bool) $row->is_featured)>
                                                <label class="form-check-label">Featured</label>
                                            </div>
                                        </div>
                                        <div class="col-md-2">
                                            <div class="form-check form-switch mt-2">
                                                <input class="form-check-input" type="checkbox" name="claim_required" value="1" @checked((bool) $row->claim_required)>
                                                <label class="form-check-label">Claim Required</label>
                                            </div>
                                        </div>
                                        <div class="col-md-2 d-grid"><button class="btn btn-primary btn-sm" type="submit">Save</button></div>
                                    </form>
                                </td>
                            </tr>
                        @empty
                            <tr>
                                <td colspan="6" class="text-center text-secondary py-4">No offers found.</td>
                            </tr>
                        @endforelse
                    </tbody>
                </table>
            </div>
        </div>

        @include('admin.operations.partials.pagination', ['paginator' => $rows])
    </div>
@endsection

