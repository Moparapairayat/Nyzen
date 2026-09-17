@extends('emails.layout')

@section('content')
    <p style="margin:0 0 12px 0;font-size:15px;line-height:22px;color:#2d254c;">
        Hi <strong>{{ $name }}</strong>,
    </p>
    <p style="margin:0 0 12px 0;font-size:15px;line-height:22px;color:#2d254c;">
        Welcome to {{ $brandName }}. Your account is now active and ready to use.
    </p>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:16px 0;">
        <tr>
            <td style="background:#f2edff;border:1px solid #ddd1ff;border-radius:14px;padding:14px;">
                <p style="margin:0;font-size:14px;line-height:20px;color:#5f577f;">
                    Keep your account secure by never sharing OTP or PIN with anyone.
                </p>
            </td>
        </tr>
    </table>

    <a href="{{ $appUrl }}"
       style="display:inline-block;background:#5f38c9;color:#ffffff;text-decoration:none;border-radius:10px;padding:11px 16px;font-size:14px;font-weight:700;">
        Start with {{ $brandName }}
    </a>
@endsection
