@extends('emails.layout')

@section('content')
    <p style="margin:0 0 22px 0;font-size:16px;line-height:25px;color:#3E4D49;">
        {{ $messageText }}
    </p>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 24px 0;">
        <tr>
            <td style="background:#FFF6F5;border:1px solid #F7D4D1;border-radius:16px;padding:18px 20px;">
                <div style="font-size:15px;line-height:21px;font-weight:700;color:#8A1F1A;">Wasn’t you?</div>
                <div style="margin-top:6px;font-size:14px;line-height:22px;color:#5B3B38;">
                    Change your password in the app straight away: it signs every other phone out.
                    Then freeze your cards and write to
                    <a href="mailto:security@nyzen.one" style="color:#8A1F1A;font-weight:700;text-decoration:none;">security@nyzen.one</a>.
                </div>
            </td>
        </tr>
    </table>

    <p style="margin:0 0 18px 0;font-size:14px;line-height:22px;color:#6B7B77;">
        If it was you, there’s nothing to do.
    </p>

    @include('emails.partials.button', ['href' => rtrim($appUrl, '/').'/open/security', 'label' => 'Check your security', 'margin' => '0 0 14px 0'])
    <p style="margin:0;font-size:13px;line-height:20px;color:#6B7B77;">
        <a href="{{ rtrim($appUrl, '/') }}/security" style="color:#007A6C;font-weight:700;text-decoration:none;">How we keep your account safe</a>
    </p>
@endsection
