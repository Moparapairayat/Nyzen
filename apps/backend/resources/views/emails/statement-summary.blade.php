@extends('emails.layout')

@php
    $currency = strtoupper((string) ($summary['display_currency'] ?? 'USD'));
    $money = fn ($value) => \App\Support\NotificationEmail::money((float) $value, $currency);
    $cells = [
        ['Opening balance', $money($summary['opening_balance'] ?? 0), '#0B1714'],
        ['Money in', '+'.$money($summary['total_credit_amount'] ?? 0), '#007A6C'],
        ['Money out', '−'.$money($summary['total_debit_amount'] ?? 0), '#0B1714'],
        ['Closing balance', $money($summary['closing_balance'] ?? 0), '#0B1714'],
    ];
@endphp

@section('content')
    <p style="margin:0 0 22px 0;font-size:16px;line-height:25px;color:#3E4D49;">
        {{ $recipientName }}, here’s how {{ $periodLabel }} went:
        {{ (int) ($summary['total_transaction_count'] ?? 0) }} {{ (int) ($summary['total_transaction_count'] ?? 0) === 1 ? 'transaction' : 'transactions' }} in {{ $currency }}.
    </p>

    {{-- The four numbers that matter, two by two. --}}
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 24px 0;border:1px solid #E2E8E6;border-radius:16px;">
        @foreach (array_chunk($cells, 2) as $rowIndex => $row)
            <tr>
                @foreach ($row as $cellIndex => [$label, $value, $color])
                    <td width="50%" valign="top" style="padding:16px 18px;{{ $rowIndex > 0 ? 'border-top:1px solid #EDF1EF;' : '' }}{{ $cellIndex > 0 ? 'border-left:1px solid #EDF1EF;' : '' }}">
                        <div style="font-size:12px;line-height:16px;color:#6B7B77;">{{ $label }}</div>
                        <div style="margin-top:4px;font-size:17px;line-height:23px;font-weight:800;color:{{ $color }};">{{ $value }}</div>
                    </td>
                @endforeach
            </tr>
        @endforeach
    </table>

    @if (!empty($entries) && is_array($entries))
        <div style="margin:0 0 8px 0;font-size:12px;line-height:16px;letter-spacing:1.2px;text-transform:uppercase;font-weight:700;color:#6B7B77;">
            Latest activity
        </div>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 26px 0;">
            @foreach ($entries as $entry)
                @php
                    $amount = (float) ($entry['net_amount'] ?? 0);
                    $entryCurrency = strtoupper((string) ($entry['currency'] ?? $currency));
                @endphp
                <tr>
                    <td valign="top" style="padding:12px 0;border-top:1px solid #EDF1EF;">
                        <div style="font-size:14px;line-height:20px;font-weight:700;color:#0B1714;">{{ $entry['title'] ?? 'Transaction' }}</div>
                        <div style="margin-top:2px;font-size:12px;line-height:17px;color:#6B7B77;">
                            {{ $entry['subtitle'] ?? ($entry['reference'] ?? '') }} · {{ $entry['status_text'] ?? 'Completed' }}
                        </div>
                    </td>
                    <td valign="top" align="right" style="padding:12px 0;border-top:1px solid #EDF1EF;font-size:14px;line-height:20px;font-weight:700;white-space:nowrap;color:{{ $amount >= 0 ? '#007A6C' : '#0B1714' }};">
                        {{ $amount >= 0 ? '+' : '−' }}{{ \App\Support\NotificationEmail::money($amount, $entryCurrency) }}
                    </td>
                </tr>
            @endforeach
        </table>
    @endif

    @include('emails.partials.button', ['href' => rtrim($appUrl, '/').'/open/statements', 'label' => 'See the full statement', 'margin' => '0 0 14px 0'])
    <p style="margin:0;font-size:13px;line-height:20px;color:#6B7B77;">
        Download it as a PDF in the app; every copy can be checked at
        <a href="{{ $appUrl }}/verify/statement" style="color:#007A6C;font-weight:700;text-decoration:none;">nyzen.one/verify/statement</a>.
    </p>
@endsection
