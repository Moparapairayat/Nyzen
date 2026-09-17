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
            <div class="card-header"><h6 class="mb-0">Add Banner</h6></div>
            <div class="card-body">
                <form method="POST" action="{{ route('admin.banner.store') }}" class="row g-2">
                    @csrf
                    <div class="col-md-3">
                        <input type="text" class="form-control" name="title" placeholder="Title" required>
                    </div>
                    <div class="col-md-3">
                        <input type="text" class="form-control" name="subtitle" placeholder="Subtitle">
                    </div>
                    <div class="col-md-2">
                        <input type="text" class="form-control" name="badge" placeholder="Badge">
                    </div>
                    <div class="col-md-2">
                        <input type="text" class="form-control" name="action" placeholder="Action screen">
                    </div>
                    <div class="col-md-1">
                        <input type="text" class="form-control" name="color_start" placeholder="#5A3DCC" value="#5A3DCC" required>
                    </div>
                    <div class="col-md-1">
                        <input type="text" class="form-control" name="color_end" placeholder="#8E44FF" value="#8E44FF" required>
                    </div>
                    <div class="col-md-2">
                        <div class="form-check form-switch mt-2">
                            <input class="form-check-input" type="checkbox" name="is_active" id="new_banner_active" value="1" checked>
                            <label class="form-check-label" for="new_banner_active">Active</label>
                        </div>
                    </div>
                    <div class="col-md-2 d-grid">
                        <button type="submit" class="btn btn-primary">Add Banner</button>
                    </div>
                </form>
            </div>
        </div>

        <div class="custom--card card">
            <div class="table-responsive">
                <table class="table table--light style--two custom-data-table mb-0">
                    <thead>
                        <tr>
                            <th>#</th>
                            <th>Title</th>
                            <th>Subtitle</th>
                            <th>Badge</th>
                            <th>Action</th>
                            <th>Colors</th>
                            <th>Status</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        @forelse ($rows as $index => $row)
                            @php($formId = 'banner-form-'.$index)
                            <tr>
                                <td>{{ $index + 1 }}</td>
                                <td><input type="text" form="{{ $formId }}" name="title" class="form-control form-control-sm" value="{{ $row['title'] ?? '' }}" required></td>
                                <td><input type="text" form="{{ $formId }}" name="subtitle" class="form-control form-control-sm" value="{{ $row['subtitle'] ?? '' }}"></td>
                                <td><input type="text" form="{{ $formId }}" name="badge" class="form-control form-control-sm" value="{{ $row['badge'] ?? '' }}"></td>
                                <td><input type="text" form="{{ $formId }}" name="action" class="form-control form-control-sm" value="{{ $row['action'] ?? '' }}"></td>
                                <td>
                                    <div class="d-flex gap-2">
                                        <input type="text" form="{{ $formId }}" name="color_start" class="form-control form-control-sm" value="{{ strtoupper((string) ($row['color_start'] ?? '#5A3DCC')) }}" style="max-width: 110px" required>
                                        <input type="text" form="{{ $formId }}" name="color_end" class="form-control form-control-sm" value="{{ strtoupper((string) ($row['color_end'] ?? '#8E44FF')) }}" style="max-width: 110px" required>
                                    </div>
                                </td>
                                <td>
                                    <div class="form-check form-switch m-0">
                                        <input class="form-check-input" type="checkbox" form="{{ $formId }}" name="is_active" value="1" @checked((bool) ($row['is_active'] ?? true))>
                                    </div>
                                </td>
                                <td class="d-flex gap-2">
                                    <form id="{{ $formId }}" method="POST" action="{{ route('admin.banner.update', $index) }}">
                                        @csrf
                                        @method('PATCH')
                                    </form>
                                    <button type="submit" form="{{ $formId }}" class="btn btn-outline-primary btn-sm">Save</button>
                                    <form method="POST" action="{{ route('admin.banner.delete', $index) }}" onsubmit="return confirm('Remove this banner?')">
                                        @csrf
                                        @method('DELETE')
                                        <button type="submit" class="btn btn-outline-danger btn-sm">Delete</button>
                                    </form>
                                </td>
                            </tr>
                        @empty
                            <tr>
                                <td colspan="8" class="text-center text-secondary py-4">No banners configured.</td>
                            </tr>
                        @endforelse
                    </tbody>
                </table>
            </div>
        </div>
    </div>
@endsection

