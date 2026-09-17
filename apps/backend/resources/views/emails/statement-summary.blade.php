@extends('emails.layout')

@section('content')
    <p style="margin:0 0 12px 0;font-size:15px;line-height:22px;color:#2d254c;">
        {{ $recipientName }}, your {{ $periodLabel }} statement is ready.
    </p>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:16px 0 18px 0;">
        <tr>
            <td style="background:#f7f4ff;border:1px solid #e4dcff;border-radius:16px;padding:16px;">
                <p style="margin:0 0 8px 0;font-size:13px;line-height:19px;color:#5f577f;">
                    <strong style="color:#1f1a38;">Opening Balance:</strong>
                    {{ number_format((float) ($summary['opening_balance'] ?? 0), 2, '.', ',') }} {{ strtoupper((string) ($summary['display_currency'] ?? 'USD')) }}
                </p>
                <p style="margin:0 0 8px 0;font-size:13px;line-height:19px;color:#5f577f;">
                    <strong style="color:#1f1a38;">Closing Balance:</strong>
                    {{ number_format((float) ($summary['closing_balance'] ?? 0), 2, '.', ',') }} {{ strtoupper((string) ($summary['display_currency'] ?? 'USD')) }}
                </p>
                <p style="margin:0 0 8px 0;font-size:13px;line-height:19px;color:#5f577f;">
                    <strong style="color:#1f1a38;">Credits:</strong>
                    {{ number_format((float) ($summary['total_credit_amount'] ?? 0), 2, '.', ',') }} {{ strtoupper((string) ($summary['display_currency'] ?? 'USD')) }}
                </p>
                <p style="margin:0 0 8px 0;font-size:13px;line-height:19px;color:#5f577f;">
                    <strong style="color:#1f1a38;">Debits:</strong>
                    {{ number_format((float) ($summary['total_debit_amount'] ?? 0), 2, '.', ',') }} {{ strtoupper((string) ($summary['display_currency'] ?? 'USD')) }}
                </p>
                <p style="margin:0;font-size:13px;line-height:19px;color:#5f577f;">
                    <strong style="color:#1f1a38;">Transactions:</strong>
                    {{ (int) ($summary['total_transaction_count'] ?? 0) }}
                </p>
            </td>
        </tr>
    </table>

    @if (!empty($entries) && is_array($entries))
        <p style="margin:0 0 10px 0;font-size:13px;line-height:19px;color:#695e90;font-weight:700;">
            Recent statement activity
        </p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
            @foreach ($entries as $entry)
                <tr>
                    <td style="padding:10px 0;border-top:1px solid #ece7ff;">
                        <p style="margin:0 0 4px 0;font-size:14px;line-height:19px;color:#1f1a38;font-weight:700;">
                            {{ $entry['title'] ?? 'Transaction' }}
                        </p>
                        <p style="margin:0 0 4px 0;font-size:12px;line-height:17px;color:#695e90;">
                            {{ $entry['subtitle'] ?? ($entry['reference'] ?? '') }}
                        </p>
                        <p style="margin:0;font-size:12px;line-height:17px;color:#5f577f;">
                            {{ strtoupper((string) ($entry['status_text'] ?? 'Completed')) }} &middot;
                            {{ number_format((float) ($entry['net_amount'] ?? 0), 2, '.', ',') }} {{ strtoupper((string) ($entry['currency'] ?? 'USD')) }}
                        </p>
                    </td>
                </tr>
            @endforeach
        </table>
    @endif

    <a href="{{ $appUrl }}"
       style="display:inline-block;margin-top:18px;background:#5f38c9;color:#ffffff;text-decoration:none;border-radius:10px;padding:11px 16px;font-size:14px;font-weight:700;">
        Open {{ $brandName }}
    </a>
@endsection

