{{-- A button that survives every email client, Outlook included. --}}
<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:{{ $margin ?? '8px 0 0 0' }};">
    <tr>
        <td align="center" bgcolor="#021A17" style="border-radius:999px;background:#021A17;">
            <a href="{{ $href }}" target="_blank"
               style="display:inline-block;padding:14px 26px;font-size:15px;line-height:18px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:999px;">
                {{ $label }} &rarr;
            </a>
        </td>
    </tr>
</table>
