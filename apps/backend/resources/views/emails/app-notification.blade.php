@extends('emails.layout')

@section('content')
    <p style="margin:0 0 22px 0;font-size:16px;line-height:25px;color:#3E4D49;">
        {{ $messageText }}
    </p>

    @if (!empty($details) && is_array($details))
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 24px 0;border:1px solid #E2E8E6;border-radius:16px;border-collapse:separate;">
            @foreach ($details as $label => $value)
                <tr>
                    <td valign="top" style="padding:13px 18px;font-size:14px;line-height:20px;color:#6B7B77;white-space:nowrap;{{ $loop->first ? '' : 'border-top:1px solid #EDF1EF;' }}">
                        {{ $label }}
                    </td>
                    <td align="right" valign="top" style="padding:13px 18px;font-size:14px;line-height:20px;font-weight:700;color:#0B1714;word-break:break-word;{{ $loop->first ? '' : 'border-top:1px solid #EDF1EF;' }}">
                        {{ $value }}
                    </td>
                </tr>
            @endforeach
        </table>
    @endif

    @if (!empty($note))
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 24px 0;">
            <tr>
                <td style="background:#F2F7F5;border:1px solid #D6E6E0;border-radius:14px;padding:14px 18px;font-size:14px;line-height:21px;color:#3E4D49;">
                    {{ $note }}
                </td>
            </tr>
        </table>
    @endif

    @if (!empty($button))
        @include('emails.partials.button', ['href' => $button['url'], 'label' => $button['label'], 'margin' => '0'])
    @endif
@endsection
