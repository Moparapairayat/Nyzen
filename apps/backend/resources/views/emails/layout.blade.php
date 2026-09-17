<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>{{ $subjectLine ?? $brandName }}</title>
</head>
<body style="margin:0;padding:0;background:#f3f1ff;color:#1f1a38;font-family:Arial,Helvetica,sans-serif;">
<span style="display:none!important;opacity:0;color:transparent;height:0;width:0;overflow:hidden;">
    {{ $subjectLine ?? $brandName }}
</span>

<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f1ff;padding:24px 10px;">
    <tr>
        <td align="center">
            <table role="presentation" width="620" cellspacing="0" cellpadding="0" style="max-width:620px;width:100%;border-collapse:separate;border-spacing:0;">
                <tr>
                    <td style="background:#311a6f;background-image:linear-gradient(135deg,#311a6f 0%,#6a38c2 58%,#8e44ff 100%);border-radius:22px 22px 0 0;padding:28px 28px 22px 28px;">
                        <div style="display:inline-block;padding:7px 12px;border:1px solid rgba(255,255,255,0.28);border-radius:999px;color:#ffffff;font-size:11px;letter-spacing:1.2px;font-weight:700;">
                            {{ strtoupper($brandName) }}
                        </div>
                        <h1 style="margin:14px 0 0 0;font-size:24px;line-height:30px;color:#ffffff;font-weight:700;">
                            {{ $subjectLine ?? $brandName }}
                        </h1>
                        <p style="margin:8px 0 0 0;font-size:14px;line-height:20px;color:rgba(255,255,255,0.88);">
                            Secure. Fast. Built for your digital finance.
                        </p>
                    </td>
                </tr>
                <tr>
                    <td style="background:#ffffff;padding:28px;border-left:1px solid #e4dcff;border-right:1px solid #e4dcff;">
                        @yield('content')
                    </td>
                </tr>
                <tr>
                    <td style="background:#f7f4ff;border:1px solid #e4dcff;border-top:none;border-radius:0 0 22px 22px;padding:18px 28px 22px 28px;">
                        <p style="margin:0 0 6px 0;font-size:12px;line-height:17px;color:#695e90;">
                            Need help? Contact us at <a href="mailto:{{ $supportEmail }}" style="color:#5f38c9;text-decoration:none;">{{ $supportEmail }}</a>
                        </p>
                        <p style="margin:0;font-size:12px;line-height:17px;color:#9a90be;">
                            &copy; {{ $year }} {{ $brandName }}. All rights reserved.
                        </p>
                    </td>
                </tr>
            </table>
        </td>
    </tr>
</table>
</body>
</html>
