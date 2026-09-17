@extends('emails.layout')

@section('content')
    <p style="margin:0 0 12px 0;font-size:15px;line-height:22px;color:#2d254c;">
        {{ $messageText }}
    </p>

    @if (!empty($details) && is_array($details))
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:16px 0;">
            <tr>
                <td style="background:#f7f4ff;border:1px solid #e4dcff;border-radius:14px;padding:14px;">
                    @foreach ($details as $label => $value)
                        <p style="margin:0 0 8px 0;font-size:13px;line-height:19px;color:#5f577f;">
                            <strong style="color:#1f1a38;">{{ $label }}:</strong> {{ $value }}
                        </p>
                    @endforeach
                </td>
            </tr>
        </table>
    @endif

    <a href="{{ $appUrl }}"
       style="display:inline-block;background:#5f38c9;color:#ffffff;text-decoration:none;border-radius:10px;padding:11px 16px;font-size:14px;font-weight:700;">
        Open {{ $brandName }}
    </a>
@endsection
