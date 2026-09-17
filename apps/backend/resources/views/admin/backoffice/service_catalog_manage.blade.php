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
                <form method="GET" class="row g-2 mb-3">
                    <div class="col-md-6">
                        <input type="text" name="q" class="form-control" placeholder="Search code, title, subtitle"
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

                <form method="POST" action="{{ route('admin.catalog.store', [$module, $category]) }}" class="row g-2">
                    @csrf
                    <div class="col-md-2"><input class="form-control" name="code" placeholder="Code" required></div>
                    <div class="col-md-3"><input class="form-control" name="title" placeholder="Title" required></div>
                    <div class="col-md-2"><input class="form-control" name="subtitle" placeholder="Subtitle"></div>
                    <div class="col-md-1"><input class="form-control" name="sort_order" type="number" min="0" value="1" required></div>
                    <div class="col-md-2">
                        <div class="form-check form-switch mt-2">
                            <input class="form-check-input" type="checkbox" name="is_active" value="1" checked>
                            <label class="form-check-label">Active</label>
                        </div>
                    </div>
                    <div class="col-md-2 d-grid"><button class="btn btn-primary" type="submit">Add</button></div>
                    <div class="col-md-12">
                        <textarea class="form-control font-monospace" name="meta_json" rows="3"
                            placeholder='{"country_code":"BD","currency":"BDT"}'></textarea>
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
                            <th>Code</th>
                            <th>Title</th>
                            <th>Subtitle</th>
                            <th>Sort</th>
                            <th>Status</th>
                            <th>Meta</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        @forelse ($rows as $row)
                            @php($formId = 'catalog-item-'.$row->id)
                            <tr>
                                <td>{{ $row->id }}</td>
                                <td>{{ $row->code }}</td>
                                <td>{{ $row->title }}</td>
                                <td>{{ $row->subtitle ?: '-' }}</td>
                                <td>{{ $row->sort_order }}</td>
                                <td>
                                    <span class="badge text-bg-light text-uppercase">{{ $row->is_active ? 'active' : 'inactive' }}</span>
                                </td>
                                <td>
                                    <code class="small">{{ json_encode($row->meta, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) }}</code>
                                </td>
                                <td class="d-flex gap-2">
                                    <button type="button" class="btn btn-outline-primary btn-sm" data-bs-toggle="collapse" data-bs-target="#{{ $formId }}-collapse">Edit</button>
                                    <form method="POST" action="{{ route('admin.catalog.delete', $row->id) }}" onsubmit="return confirm('Delete this item?')">
                                        @csrf
                                        @method('DELETE')
                                        <input type="hidden" name="module" value="{{ $module }}">
                                        <input type="hidden" name="category" value="{{ $category }}">
                                        <button type="submit" class="btn btn-outline-danger btn-sm">Delete</button>
                                    </form>
                                </td>
                            </tr>
                            <tr class="collapse" id="{{ $formId }}-collapse">
                                <td colspan="8">
                                    <form method="POST" action="{{ route('admin.catalog.update', $row->id) }}" class="row g-2 p-2 border rounded">
                                        @csrf
                                        @method('PATCH')
                                        <input type="hidden" name="module" value="{{ $module }}">
                                        <input type="hidden" name="category" value="{{ $category }}">
                                        <div class="col-md-2"><input class="form-control form-control-sm" name="code" value="{{ $row->code }}" required></div>
                                        <div class="col-md-3"><input class="form-control form-control-sm" name="title" value="{{ $row->title }}" required></div>
                                        <div class="col-md-2"><input class="form-control form-control-sm" name="subtitle" value="{{ $row->subtitle }}"></div>
                                        <div class="col-md-1"><input class="form-control form-control-sm" name="sort_order" type="number" min="0" value="{{ $row->sort_order }}" required></div>
                                        <div class="col-md-2">
                                            <div class="form-check form-switch mt-2">
                                                <input class="form-check-input" type="checkbox" name="is_active" value="1" @checked((bool) $row->is_active)>
                                                <label class="form-check-label">Active</label>
                                            </div>
                                        </div>
                                        <div class="col-md-2 d-grid"><button class="btn btn-primary btn-sm" type="submit">Save</button></div>
                                        <div class="col-md-12">
                                            <textarea class="form-control form-control-sm font-monospace" name="meta_json" rows="4">{{ json_encode($row->meta, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT) }}</textarea>
                                        </div>
                                    </form>
                                </td>
                            </tr>
                        @empty
                            <tr>
                                <td colspan="8" class="text-center text-secondary py-4">No catalog items found.</td>
                            </tr>
                        @endforelse
                    </tbody>
                </table>
            </div>
        </div>

        @include('admin.operations.partials.pagination', ['paginator' => $rows])
    </div>
@endsection

