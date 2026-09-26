@extends('emails.layout')

@section('content')
    <p style="margin:0 0 22px 0;font-size:16px;line-height:25px;color:#3E4D49;">
        {{ $messageText }}
    </p>

    @if (!empty($details) && is_array($details))
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 24px 0;border:1px solid #E2E8E6;border-radius:16px;">
            @foreach ($details as $label => $value)
                <tr>
                    <td style="padding:13px 18px;font-size:14px;line-height:20px;color:#6B7B77;{{ $loop->first ? '' : 'border-top:1px solid #EDF1EF;' }}">
                        {{ $label }}
                    </td>
                    <td align="right" style="padding:13px 18px;font-size:14px;line-height:20px;font-weight:700;color:#0B1714;{{ $loop->first ? '' : 'border-top:1px solid #EDF1EF;' }}">
                        {{ $value }}
                    </td>
                </tr>
            @endforeach
        </table>
    @endif

    @include('emails.partials.button', ['href' => $appUrl, 'label' => 'Open NyZen', 'margin' => '0'])
@endsection
