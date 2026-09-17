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

    <form method="POST" action="{{ route('admin.api.setting.update') }}">
        @csrf
        @method('PATCH')

        <div class="custom--card card mb-3">
            <div class="card-header"><h6 class="mb-0">Didit KYC</h6></div>
            <div class="card-body row g-2">
                <div class="col-md-2 form-check form-switch mt-2 ms-2">
                    <input class="form-check-input" type="checkbox" id="didit_enabled" name="didit_enabled" value="1" @checked((bool) old('didit_enabled', $provider?->didit_enabled ?? true))>
                    <label class="form-check-label" for="didit_enabled">Enabled</label>
                </div>
                <div class="col-md-2"><label class="form-label">Env</label><select class="form-select" name="didit_environment">@foreach (['live','sandbox','test','production'] as $m)<option value="{{ $m }}" @selected(old('didit_environment', (string) ($provider?->didit_environment ?? 'live'))===$m)>{{ strtoupper($m) }}</option>@endforeach</select></div>
                <div class="col-md-2"><label class="form-label">Callback</label><select class="form-select" name="didit_callback_method">@foreach (['initiator','redirect'] as $m)<option value="{{ $m }}" @selected(old('didit_callback_method', (string) ($provider?->didit_callback_method ?? 'initiator'))===$m)>{{ ucfirst($m) }}</option>@endforeach</select></div>
                <div class="col-md-2"><label class="form-label">Language</label><select class="form-select" name="didit_language">@foreach (['en'=>'English','bn'=>'Bangla'] as $k=>$l)<option value="{{ $k }}" @selected(old('didit_language', (string) ($provider?->didit_language ?? 'en'))===$k)>{{ $l }}</option>@endforeach</select></div>
                <div class="col-md-2"><label class="form-label">Timeout</label><input type="number" min="5" max="120" class="form-control" name="didit_timeout_seconds" value="{{ old('didit_timeout_seconds', (int) ($provider?->didit_timeout_seconds ?? 25)) }}"></div>
                <div class="col-md-2 form-check form-switch mt-4">
                    <input class="form-check-input" type="checkbox" id="didit_send_notification_emails" name="didit_send_notification_emails" value="1" @checked((bool) old('didit_send_notification_emails', $provider?->didit_send_notification_emails ?? false))>
                    <label class="form-check-label" for="didit_send_notification_emails">Send Emails</label>
                </div>
                <div class="col-md-6"><label class="form-label">Base URL</label><input type="url" class="form-control" name="didit_base_url" value="{{ old('didit_base_url', (string) ($provider?->didit_base_url ?? 'https://verification.didit.me')) }}"></div>
                <div class="col-md-6"><label class="form-label">Callback URL</label><input type="url" class="form-control" name="didit_callback_url" value="{{ old('didit_callback_url', (string) ($provider?->didit_callback_url ?? '')) }}"></div>
                <div class="col-md-4"><label class="form-label">Workflow ID</label><input type="text" class="form-control" name="didit_workflow_id" value="{{ old('didit_workflow_id', (string) ($provider?->didit_workflow_id ?? '')) }}"></div>
                <div class="col-md-4"><label class="form-label">API Key</label><input type="password" class="form-control" name="didit_api_key" autocomplete="new-password"></div>
                <div class="col-md-4"><label class="form-label">Webhook Secret</label><input type="password" class="form-control" name="didit_webhook_secret" autocomplete="new-password"></div>
            </div>
        </div>

        <div class="custom--card card mb-3">
            <div class="card-header"><h6 class="mb-0">Resend</h6></div>
            <div class="card-body row g-2">
                <div class="col-md-2 form-check form-switch mt-2 ms-2">
                    <input class="form-check-input" type="checkbox" id="resend_enabled" name="resend_enabled" value="1" @checked((bool) old('resend_enabled', $provider?->resend_enabled ?? true))>
                    <label class="form-check-label" for="resend_enabled">Enabled</label>
                </div>
                <div class="col-md-5"><label class="form-label">From</label><input type="text" class="form-control" name="resend_from" value="{{ old('resend_from', (string) ($provider?->resend_from ?? 'support@nyzen.space')) }}"></div>
                <div class="col-md-5"><label class="form-label">URL</label><input type="url" class="form-control" name="resend_url" value="{{ old('resend_url', (string) ($provider?->resend_url ?? 'https://api.resend.com/emails')) }}"></div>
                <div class="col-md-12"><label class="form-label">API Key</label><input type="password" class="form-control" name="resend_api_key" autocomplete="new-password"></div>
            </div>
        </div>
        <div class="custom--card card mb-3">
            <div class="card-header"><h6 class="mb-0">bKash</h6></div>
            <div class="card-body row g-2">
                <div class="col-md-2 form-check form-switch mt-2 ms-2">
                    <input class="form-check-input" type="checkbox" id="bkash_enabled" name="bkash_enabled" value="1" @checked((bool) old('bkash_enabled', $provider?->bkash_enabled ?? true))>
                    <label class="form-check-label" for="bkash_enabled">Enabled</label>
                </div>
                <div class="col-md-7"><label class="form-label">Base URL</label><input type="url" class="form-control" name="bkash_base_url" value="{{ old('bkash_base_url', (string) ($provider?->bkash_base_url ?? '')) }}"></div>
                <div class="col-md-3"><label class="form-label">Timeout</label><input type="number" min="5" max="120" class="form-control" name="bkash_timeout_seconds" value="{{ old('bkash_timeout_seconds', (int) ($provider?->bkash_timeout_seconds ?? 25)) }}"></div>
                <div class="col-md-3"><label class="form-label">Username</label><input type="password" class="form-control" name="bkash_username" autocomplete="new-password"></div>
                <div class="col-md-3"><label class="form-label">Password</label><input type="password" class="form-control" name="bkash_password" autocomplete="new-password"></div>
                <div class="col-md-3"><label class="form-label">App Key</label><input type="password" class="form-control" name="bkash_app_key" autocomplete="new-password"></div>
                <div class="col-md-3"><label class="form-label">App Secret</label><input type="password" class="form-control" name="bkash_app_secret" autocomplete="new-password"></div>
            </div>
        </div>

        <div class="custom--card card mb-3">
            <div class="card-header"><h6 class="mb-0">Dodo Payments</h6></div>
            <div class="card-body row g-2">
                <div class="col-md-2 form-check form-switch mt-2 ms-2">
                    <input class="form-check-input" type="checkbox" id="dodo_enabled" name="dodo_enabled" value="1" @checked((bool) old('dodo_enabled', $provider?->dodo_enabled ?? true))>
                    <label class="form-check-label" for="dodo_enabled">Enabled</label>
                </div>
                <div class="col-md-2 form-check form-switch mt-2">
                    <input class="form-check-input" type="checkbox" id="dodo_use_native_sdk" name="dodo_use_native_sdk" value="1" @checked((bool) old('dodo_use_native_sdk', $provider?->dodo_use_native_sdk ?? false))>
                    <label class="form-check-label" for="dodo_use_native_sdk">Native SDK</label>
                </div>
                <div class="col-md-3"><label class="form-label">Environment</label><select class="form-select" name="dodo_environment">@foreach (['live_mode','test_mode','sandbox','live','test','production'] as $m)<option value="{{ $m }}" @selected(old('dodo_environment', (string) ($provider?->dodo_environment ?? 'live_mode'))===$m)>{{ strtoupper($m) }}</option>@endforeach</select></div>
                <div class="col-md-2"><label class="form-label">Timeout</label><input type="number" min="5" max="120" class="form-control" name="dodo_timeout_seconds" value="{{ old('dodo_timeout_seconds', (int) ($provider?->dodo_timeout_seconds ?? 25)) }}"></div>
                <div class="col-md-3"><label class="form-label">Methods csv</label><input type="text" class="form-control" name="dodo_payment_methods" value="{{ old('dodo_payment_methods', (string) ($provider?->dodo_payment_methods ?? 'credit,debit')) }}"></div>
                <div class="col-md-6"><label class="form-label">Base URL</label><input type="url" class="form-control" name="dodo_base_url" value="{{ old('dodo_base_url', (string) ($provider?->dodo_base_url ?? 'https://live.dodopayments.com')) }}"></div>
                <div class="col-md-6"><label class="form-label">Add Money Product ID</label><input type="text" class="form-control" name="dodo_add_money_product_id" value="{{ old('dodo_add_money_product_id', (string) ($provider?->dodo_add_money_product_id ?? '')) }}"></div>
                <div class="col-md-4"><label class="form-label">API Key</label><input type="password" class="form-control" name="dodo_api_key" autocomplete="new-password"></div>
                <div class="col-md-4"><label class="form-label">Publishable Key</label><input type="password" class="form-control" name="dodo_publishable_key" autocomplete="new-password"></div>
                <div class="col-md-4"><label class="form-label">Webhook Secret</label><input type="password" class="form-control" name="dodo_webhook_secret" autocomplete="new-password"></div>
            </div>
        </div>
        <div class="custom--card card mb-3">
            <div class="card-header"><h6 class="mb-0">Reloadly Airtime</h6></div>
            <div class="card-body row g-2">
                <div class="col-md-2 form-check form-switch mt-2 ms-2">
                    <input class="form-check-input" type="checkbox" id="reloadly_enabled" name="reloadly_enabled" value="1" @checked((bool) old('reloadly_enabled', $provider?->reloadly_enabled ?? true))>
                    <label class="form-check-label" for="reloadly_enabled">Enabled</label>
                </div>
                <div class="col-md-2"><label class="form-label">Environment</label><select class="form-select" name="reloadly_environment">@foreach (['sandbox','test','live','production'] as $m)<option value="{{ $m }}" @selected(old('reloadly_environment', (string) ($provider?->reloadly_environment ?? 'sandbox'))===$m)>{{ strtoupper($m) }}</option>@endforeach</select></div>
                <div class="col-md-2"><label class="form-label">Timeout</label><input type="number" min="5" max="120" class="form-control" name="reloadly_timeout_seconds" value="{{ old('reloadly_timeout_seconds', (int) ($provider?->reloadly_timeout_seconds ?? 20)) }}"></div>
                <div class="col-md-2"><label class="form-label">Country Code</label><input type="text" class="form-control" name="reloadly_sender_country_code" value="{{ old('reloadly_sender_country_code', (string) ($provider?->reloadly_sender_country_code ?? '')) }}"></div>
                <div class="col-md-4"><label class="form-label">Sender Phone</label><input type="text" class="form-control" name="reloadly_sender_phone" value="{{ old('reloadly_sender_phone', (string) ($provider?->reloadly_sender_phone ?? '')) }}"></div>
                <div class="col-md-4"><label class="form-label">Auth URL</label><input type="url" class="form-control" name="reloadly_auth_url" value="{{ old('reloadly_auth_url', (string) ($provider?->reloadly_auth_url ?? 'https://auth.reloadly.com/oauth/token')) }}"></div>
                <div class="col-md-4"><label class="form-label">Base URL</label><input type="url" class="form-control" name="reloadly_base_url" value="{{ old('reloadly_base_url', (string) ($provider?->reloadly_base_url ?? 'https://topups-sandbox.reloadly.com')) }}"></div>
                <div class="col-md-4"><label class="form-label">Audience</label><input type="text" class="form-control" name="reloadly_audience" value="{{ old('reloadly_audience', (string) ($provider?->reloadly_audience ?? 'https://topups-sandbox.reloadly.com')) }}"></div>
                <div class="col-md-6"><label class="form-label">Client ID</label><input type="password" class="form-control" name="reloadly_client_id" autocomplete="new-password"></div>
                <div class="col-md-6"><label class="form-label">Client Secret</label><input type="password" class="form-control" name="reloadly_client_secret" autocomplete="new-password"></div>
            </div>
        </div>

        <div class="custom--card card mb-3">
            <div class="card-header"><h6 class="mb-0">Reloadly Gift Cards</h6></div>
            <div class="card-body row g-2">
                <div class="col-md-2 form-check form-switch mt-2 ms-2">
                    <input class="form-check-input" type="checkbox" id="reloadly_giftcards_enabled" name="reloadly_giftcards_enabled" value="1" @checked((bool) old('reloadly_giftcards_enabled', $provider?->reloadly_giftcards_enabled ?? true))>
                    <label class="form-check-label" for="reloadly_giftcards_enabled">Enabled</label>
                </div>
                <div class="col-md-2"><label class="form-label">Environment</label><select class="form-select" name="reloadly_giftcards_environment">@foreach (['sandbox','test','live','production'] as $m)<option value="{{ $m }}" @selected(old('reloadly_giftcards_environment', (string) ($provider?->reloadly_giftcards_environment ?? 'sandbox'))===$m)>{{ strtoupper($m) }}</option>@endforeach</select></div>
                <div class="col-md-2"><label class="form-label">Timeout</label><input type="number" min="5" max="120" class="form-control" name="reloadly_giftcards_timeout_seconds" value="{{ old('reloadly_giftcards_timeout_seconds', (int) ($provider?->reloadly_giftcards_timeout_seconds ?? 20)) }}"></div>
                <div class="col-md-4"><label class="form-label">Auth URL</label><input type="url" class="form-control" name="reloadly_giftcards_auth_url" value="{{ old('reloadly_giftcards_auth_url', (string) ($provider?->reloadly_giftcards_auth_url ?? 'https://auth.reloadly.com/oauth/token')) }}"></div>
                <div class="col-md-4"><label class="form-label">Base URL</label><input type="url" class="form-control" name="reloadly_giftcards_base_url" value="{{ old('reloadly_giftcards_base_url', (string) ($provider?->reloadly_giftcards_base_url ?? 'https://giftcards-sandbox.reloadly.com')) }}"></div>
                <div class="col-md-4"><label class="form-label">Audience</label><input type="text" class="form-control" name="reloadly_giftcards_audience" value="{{ old('reloadly_giftcards_audience', (string) ($provider?->reloadly_giftcards_audience ?? 'https://giftcards-sandbox.reloadly.com')) }}"></div>
                <div class="col-md-6"><label class="form-label">Client ID</label><input type="password" class="form-control" name="reloadly_giftcards_client_id" autocomplete="new-password"></div>
                <div class="col-md-6"><label class="form-label">Client Secret</label><input type="password" class="form-control" name="reloadly_giftcards_client_secret" autocomplete="new-password"></div>
            </div>
        </div>

        <div class="custom--card card mb-3">
            <div class="card-header"><h6 class="mb-0">Circle</h6></div>
            <div class="card-body row g-2">
                <div class="col-md-2 form-check form-switch mt-2 ms-2">
                    <input class="form-check-input" type="checkbox" id="circle_enabled" name="circle_enabled" value="1" @checked((bool) old('circle_enabled', $provider?->circle_enabled ?? true))>
                    <label class="form-check-label" for="circle_enabled">Enabled</label>
                </div>
                <div class="col-md-2"><label class="form-label">Environment</label><select class="form-select" name="circle_environment">@foreach (['sandbox','test','live','production'] as $m)<option value="{{ $m }}" @selected(old('circle_environment', (string) ($provider?->circle_environment ?? 'sandbox'))===$m)>{{ strtoupper($m) }}</option>@endforeach</select></div>
                <div class="col-md-2"><label class="form-label">Account Type</label><select class="form-select" name="circle_account_type">@foreach (['EOA','SCA'] as $m)<option value="{{ $m }}" @selected(strtoupper((string) old('circle_account_type', (string) ($provider?->circle_account_type ?? 'EOA')))===$m)>{{ $m }}</option>@endforeach</select></div>
                <div class="col-md-2"><label class="form-label">Timeout</label><input type="number" min="5" max="120" class="form-control" name="circle_timeout_seconds" value="{{ old('circle_timeout_seconds', (int) ($provider?->circle_timeout_seconds ?? 25)) }}"></div>
                <div class="col-md-6"><label class="form-label">Base URL</label><input type="url" class="form-control" name="circle_base_url" value="{{ old('circle_base_url', (string) ($provider?->circle_base_url ?? 'https://api.circle.com/v1/w3s')) }}"></div>
                <div class="col-md-6"><label class="form-label">Wallet Set ID</label><input type="text" class="form-control" name="circle_wallet_set_id" value="{{ old('circle_wallet_set_id', (string) ($provider?->circle_wallet_set_id ?? '')) }}"></div>
                <div class="col-md-6"><label class="form-label">API Key</label><input type="password" class="form-control" name="circle_api_key" autocomplete="new-password"></div>
                <div class="col-md-6"><label class="form-label">Entity Secret Hex</label><input type="password" class="form-control" name="circle_entity_secret_hex" autocomplete="new-password"></div>
            </div>
        </div>
        <div class="custom--card card mb-3">
            <div class="card-header"><h6 class="mb-0">Strowallet Virtual Card</h6></div>
            <div class="card-body row g-2">
                <div class="col-md-2 form-check form-switch mt-2 ms-2">
                    <input class="form-check-input" type="checkbox" id="strowallet_enabled" name="strowallet_enabled" value="1" @checked((bool) old('strowallet_enabled', $provider?->strowallet_enabled ?? true))>
                    <label class="form-check-label" for="strowallet_enabled">Enabled</label>
                </div>
                <div class="col-md-2"><label class="form-label">Mode</label><select class="form-select" name="strowallet_mode">@foreach (['live','sandbox','test'] as $m)<option value="{{ $m }}" @selected(old('strowallet_mode', (string) ($provider?->strowallet_mode ?? 'sandbox'))===$m)>{{ strtoupper($m) }}</option>@endforeach</select></div>
                <div class="col-md-2"><label class="form-label">Card Type</label><input type="text" class="form-control" name="strowallet_card_type" value="{{ old('strowallet_card_type', (string) ($provider?->strowallet_card_type ?? 'visa')) }}"></div>
                <div class="col-md-2"><label class="form-label">Timeout</label><input type="number" min="5" max="120" class="form-control" name="strowallet_timeout_seconds" value="{{ old('strowallet_timeout_seconds', (int) ($provider?->strowallet_timeout_seconds ?? 25)) }}"></div>
                <div class="col-md-4"><label class="form-label">Base URL</label><input type="url" class="form-control" name="strowallet_base_url" value="{{ old('strowallet_base_url', (string) ($provider?->strowallet_base_url ?? 'https://strowallet.com/api/bitvcard')) }}"></div>
                <div class="col-md-6"><label class="form-label">Public Key</label><input type="password" class="form-control" name="strowallet_public_key" autocomplete="new-password"></div>
                <div class="col-md-6"><label class="form-label">Secret Key</label><input type="password" class="form-control" name="strowallet_secret_key" autocomplete="new-password"></div>
                <div class="col-md-6"><label class="form-label">Virtual Provider</label><input type="text" class="form-control" name="virtual_card_provider" value="{{ old('virtual_card_provider', (string) ($provider?->virtual_card_provider ?? 'strowallet')) }}"></div>
                <div class="col-md-6"><label class="form-label">Physical Provider</label><input type="text" class="form-control" name="physical_card_provider" value="{{ old('physical_card_provider', (string) ($provider?->physical_card_provider ?? 'coming_soon')) }}"></div>
            </div>
        </div>

        <div class="custom--card card mb-3">
            <div class="card-body d-flex flex-wrap gap-2 align-items-center justify-content-between">
                <div class="text-secondary small">Leave secret fields blank to keep current saved value.</div>
                <button type="submit" class="btn btn-primary">Save API Settings</button>
            </div>
        </div>
    </form>
</div>
@endsection
