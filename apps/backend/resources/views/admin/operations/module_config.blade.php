@extends('admin.layouts.app')

@section('title', $title)
@section('page_title', $title)
@section('page_subtitle')
    <span class="text-muted">{{ $subtitle }}</span>
@endsection

@section('panel')
    <div class="p-3">
        <div class="custom--card card">
            <div class="card-body">
                <h6 class="mb-2">Module Key</h6>
                <p class="mb-3 text-uppercase fw-semibold">{{ $module }}</p>
                <p class="mb-0 text-secondary">
                    This page is now live. Next step is editable fee/limit controls for this module.
                </p>
            </div>
        </div>
    </div>
@endsection

