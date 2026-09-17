@extends('admin.layouts.app')

@section('title', $title)
@section('page_title', $title)
@section('page_subtitle')
    <span class="text-muted">{{ $subtitle }}</span>
@endsection

@section('panel')
    <div class="p-3">
        <form method="POST" action="{{ route('admin.module.setting.update') }}">
            @csrf
            @method('PATCH')

            <div class="custom--card card mb-3">
                <div class="card-body">
                    <div class="row g-3">
                        @php
                            $switches = [
                                'maintenance_mode' => 'Maintenance Mode',
                                'wallet_enabled' => 'Wallet',
                                'transfer_enabled' => 'Send Money',
                                'payment_enabled' => 'Payment',
                                'bill_pay_enabled' => 'Bill Pay',
                                'request_money_enabled' => 'Request Money',
                                'bank_transfer_enabled' => 'Bank Transfer',
                                'benefits_enabled' => 'Benefits',
                                'airtime_enabled' => 'Airtime',
                            ];
                        @endphp

                        @foreach ($switches as $key => $label)
                            <div class="col-md-4">
                                <div class="form-check form-switch mt-2">
                                    <input class="form-check-input" type="checkbox" id="{{ $key }}" name="{{ $key }}" value="1"
                                        @checked((bool) old($key, $module->{$key}))>
                                    <label class="form-check-label fw-semibold" for="{{ $key }}">{{ $label }}</label>
                                </div>
                            </div>
                        @endforeach
                    </div>
                </div>
            </div>

            <div class="custom--card card">
                <div class="card-body d-flex justify-content-end">
                    <button type="submit" class="btn btn-primary">Save Module Settings</button>
                </div>
            </div>
        </form>
    </div>
@endsection

