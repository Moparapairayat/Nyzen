@extends('emails.layout')

@section('content')
    <p style="margin:0 0 12px 0;font-size:15px;line-height:22px;color:#2d254c;">
        {{ $messageText }}
    </p>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:16px 0;">
        <tr>
            <td style="background:#fff5f5;border:1px solid #ffd5d5;border-radius:14px;padding:14px;">
                <p style="margin:0;font-size:14px;line-height:20px;color:#9d2d2d;">
                    If this activity was not initiated by you, contact support immediately.
                </p>
            </td>
        </tr>
    </table>

    <a href="mailto:{{ $supportEmail }}"
       style="display:inline-block;background:#5f38c9;color:#ffffff;text-decoration:none;border-radius:10px;padding:11px 16px;font-size:14px;font-weight:700;">
        Contact Support
    </a>
@endsection
