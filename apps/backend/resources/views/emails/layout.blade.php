{{--
    Every NyZen email: the night band with the wordmark, the message on white, and a quiet footer.
    Tables and inline styles only, so Gmail, Outlook and Apple Mail all draw it the same; it reads
    fine with images off too (the wordmark falls back to its name).
--}}
@php
    $site = rtrim($appUrl ?? 'https://nyzen.one', '/');
    $preheader = $preheader ?? ($subjectLine ?? $brandName);
@endphp
<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="x-apple-disable-message-reformatting">
    <meta name="color-scheme" content="light">
    <meta name="supported-color-schemes" content="light">
    <title>{{ $subjectLine ?? $brandName }}</title>
</head>
<body style="margin:0;padding:0;background:#EEF2F0;color:#0B1714;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
{{-- The line inboxes show beside the subject. --}}
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">
    {{ $preheader }}&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;
</div>

<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#EEF2F0;">
    <tr>
        <td align="center" style="padding:32px 12px;">
            <table role="presentation" width="560" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:560px;">
                {{-- The night band --}}
                <tr>
                    <td style="background:#021A17;border-radius:20px 20px 0 0;padding:26px 32px;">
                        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                            <tr>
                                <td align="left" valign="middle">
                                    <a href="{{ $site }}" style="text-decoration:none;">
                                        <img src="{{ $site }}/brand/nyzen-wordmark.png" width="104" height="31" alt="{{ $brandName }}"
                                             style="display:block;width:104px;height:auto;border:0;color:#FFFFFF;font-size:20px;font-weight:800;">
                                    </a>
                                </td>
                                @isset($eyebrow)
                                    <td align="right" valign="middle" style="font-size:11px;line-height:16px;letter-spacing:1.4px;text-transform:uppercase;font-weight:700;color:#6EE7C8;">
                                        {{ $eyebrow }}
                                    </td>
                                @endisset
                            </tr>
                        </table>
                    </td>
                </tr>

                {{-- The message --}}
                <tr>
                    <td style="background:#FFFFFF;padding:36px 32px 32px 32px;border-left:1px solid #E2E8E6;border-right:1px solid #E2E8E6;">
                        @isset($heading)
                            <h1 style="margin:0 0 14px 0;font-size:26px;line-height:32px;font-weight:800;letter-spacing:-0.4px;color:#0B1714;">
                                {{ $heading }}
                            </h1>
                        @endisset
                        @yield('content')
                    </td>
                </tr>

                {{-- The one rule, on every email --}}
                <tr>
                    <td style="background:#F5F7F6;padding:18px 32px;border:1px solid #E2E8E6;border-top:none;border-radius:0 0 20px 20px;">
                        <p style="margin:0;font-size:13px;line-height:20px;color:#3E4D49;">
                            <strong style="color:#0B1714;">NyZen will never ask for your password, PIN or codes.</strong>
                            Not by email, phone or chat.
                        </p>
                    </td>
                </tr>

                {{-- Footer --}}
                <tr>
                    <td style="padding:22px 32px 8px 32px;">
                        <p style="margin:0 0 8px 0;font-size:12px;line-height:18px;color:#6B7B77;">
                            Questions? Write to <a href="mailto:{{ $supportEmail }}" style="color:#007A6C;text-decoration:none;font-weight:700;">{{ $supportEmail }}</a>
                            or use Help in the app.
                        </p>
                        <p style="margin:0 0 8px 0;font-size:12px;line-height:18px;color:#6B7B77;">
                            <a href="{{ $site }}/help" style="color:#6B7B77;text-decoration:underline;">Help</a>
                            &nbsp;·&nbsp;
                            <a href="{{ $site }}/security" style="color:#6B7B77;text-decoration:underline;">Security</a>
                            &nbsp;·&nbsp;
                            <a href="{{ $site }}/privacy" style="color:#6B7B77;text-decoration:underline;">Privacy</a>
                        </p>
                        <p style="margin:0;font-size:12px;line-height:18px;color:#98A6A2;">
                            &copy; {{ $year }} {{ $brandName }}. You’re receiving this because it concerns your NyZen account.
                        </p>
                    </td>
                </tr>
            </table>
        </td>
    </tr>
</table>
</body>
</html>
