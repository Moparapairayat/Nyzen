@extends('emails.layout')

@section('content')
    <p style="margin:0 0 22px 0;font-size:16px;line-height:25px;color:#3E4D49;">
        {{ $intro }}
    </p>

    {{-- The code: large, spaced, easy to read aloud or type. --}}
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 22px 0;">
        <tr>
            <td align="center" style="background:#F2F7F5;border:1px solid #D6E6E0;border-radius:16px;padding:24px 16px;">
                <div style="font-size:12px;line-height:16px;letter-spacing:1.6px;text-transform:uppercase;font-weight:700;color:#007A6C;">
                    Your code
                </div>
                <div style="margin-top:10px;font-family:'SF Mono',SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace;font-size:38px;line-height:44px;letter-spacing:12px;font-weight:700;color:#021A17;">
                    {{ $otpCode }}
                </div>
                <div style="margin-top:12px;font-size:13px;line-height:18px;color:#6B7B77;">
                    Works for {{ $minutes }} {{ $minutes === 1 ? 'minute' : 'minutes' }}, and only once.
                </div>
            </td>
        </tr>
    </table>

    <p style="margin:0 0 6px 0;font-size:14px;line-height:22px;color:#3E4D49;">
        <strong style="color:#0B1714;">Didn’t ask for this?</strong>
        {{ $notYou }}
    </p>
@endsection
