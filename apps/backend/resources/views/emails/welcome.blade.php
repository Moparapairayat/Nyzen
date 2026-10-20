@extends('emails.layout')

@section('content')
    <p style="margin:0 0 24px 0;font-size:16px;line-height:25px;color:#3E4D49;">
        Your account is open. Three things get the most out of it, in about five minutes:
    </p>

    @php
        $steps = [
            ['Verify your identity', 'A photo of your ID and a quick selfie. It unlocks cards, account details and larger payments.'],
            ['Add money', 'Send USDT or USDC from any wallet, on ten networks. Hold dollars and USDT side by side; one USDT is one dollar.'],
            ['Turn on fingerprint login', 'One touch to get in, and a key that belongs to your phone alone.'],
        ];
    @endphp
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 26px 0;">
        @foreach ($steps as $index => [$title, $body])
            <tr>
                <td valign="top" width="44" style="padding:{{ $index === 0 ? '0' : '16px' }} 0 0 0;">
                    <div style="width:30px;height:30px;line-height:30px;border-radius:15px;background:#E2F5F0;color:#007A6C;font-size:13px;font-weight:800;text-align:center;">
                        {{ $index + 1 }}
                    </div>
                </td>
                <td valign="top" style="padding:{{ $index === 0 ? '4px' : '20px' }} 0 0 0;">
                    <div style="font-size:15px;line-height:21px;font-weight:700;color:#0B1714;">{{ $title }}</div>
                    <div style="margin-top:3px;font-size:14px;line-height:21px;color:#6B7B77;">{{ $body }}</div>
                </td>
            </tr>
        @endforeach
    </table>

    @include('emails.partials.button', ['href' => rtrim($appUrl, '/').'/open/home', 'label' => 'Open NyZen', 'margin' => '0'])
@endsection
