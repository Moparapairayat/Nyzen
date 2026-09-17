@extends('emails.layout')

@section('content')
    <p style="margin:0 0 12px 0;font-size:15px;line-height:22px;color:#2d254c;">
        Use this one-time code to continue your <strong>{{ $purposeLabel }}</strong> request.
    </p>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:16px 0;">
        <tr>
            <td style="background:#f2edff;border:1px solid #ddd1ff;border-radius:16px;padding:18px;text-align:center;">
                <div style="font-size:12px;line-height:16px;color:#6f62a2;text-transform:uppercase;letter-spacing:1px;">Verification Code</div>
                <div style="font-size:32px;line-height:38px;letter-spacing:8px;font-weight:700;color:#5d33c4;margin-top:8px;">
                    {{ $otpCode }}
                </div>
            </td>
        </tr>
    </table>

    <p style="margin:0 0 10px 0;font-size:14px;line-height:20px;color:#5f577f;">
        This code expires in <strong>{{ $minutes }} minute(s)</strong>.
    </p>
    <p style="margin:0 0 18px 0;font-size:14px;line-height:20px;color:#5f577f;">
        If you did not request this, you can safely ignore this email.
    </p>

    <a href="{{ $appUrl }}"
       style="display:inline-block;background:#5f38c9;color:#ffffff;text-decoration:none;border-radius:10px;padding:11px 16px;font-size:14px;font-weight:700;">
        Open {{ $brandName }}
    </a>
@endsection
