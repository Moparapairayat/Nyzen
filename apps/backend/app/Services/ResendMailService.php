<?php

namespace App\Services;

use App\Models\ProviderSetting;
use App\Support\NotificationEmail;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use RuntimeException;

class ResendMailService
{
    private bool $enabled;

    private string $apiKey;

    private string $from;

    private string $url;

    public function __construct()
    {
        $settings = ProviderSetting::resolve();

        $this->enabled = (bool) ($settings?->resend_enabled ?? true);
        $this->apiKey = trim((string) ($settings?->resend_api_key ?: config('services.resend.key', '')));
        $this->from = trim((string) ($settings?->resend_from ?: config('services.resend.from', '')));
        $this->url = trim((string) ($settings?->resend_url ?: config('services.resend.url', 'https://api.resend.com/emails')));
    }

    private function brandName(): string
    {
        $mailName = trim((string) config('mail.from.name', ''));
        if ($mailName !== '') {
            return $mailName;
        }

        return trim((string) config('app.name', 'NyZen')) ?: 'NyZen';
    }

    /** The website, for links in emails; the API's own address is not somewhere to send people. */
    private function appUrl(): string
    {
        return trim((string) config('services.site.url', 'https://nyzen.one')) ?: 'https://nyzen.one';
    }

    private function supportEmail(): string
    {
        return trim((string) config('mail.from.address', 'support@nyzen.one')) ?: 'support@nyzen.one';
    }

    private function baseTemplateData(): array
    {
        return [
            'brandName' => $this->brandName(),
            'appUrl' => $this->appUrl(),
            'supportEmail' => $this->supportEmail(),
            'year' => (int) now()->format('Y'),
        ];
    }

    private function renderTemplate(string $view, array $data = []): string
    {
        return (string) view($view, [
            ...$this->baseTemplateData(),
            ...$data,
        ])->render();
    }

    public function send(array|string $to, string $subject, string $html, ?string $text = null): void
    {
        if (! $this->enabled) {
            throw new RuntimeException('Resend provider is currently disabled.');
        }

        if ($this->apiKey === '' || $this->from === '') {
            throw new RuntimeException('Resend is not configured. Please set RESEND_API_KEY and RESEND_FROM.');
        }

        $payload = [
            'from' => $this->from,
            'to' => array_values((array) $to),
            'subject' => $subject,
            'html' => $html,
        ];

        if ($text !== null && trim($text) !== '') {
            $payload['text'] = $text;
        }

        $response = Http::timeout(12)
            ->acceptJson()
            ->withToken($this->apiKey)
            ->post($this->url, $payload);

        if ($response->successful()) {
            return;
        }

        Log::error('Resend email send failed', [
            'status' => $response->status(),
            'body' => $response->body(),
            'to' => $payload['to'],
            'subject' => $subject,
        ]);

        throw new RuntimeException('Unable to send email right now.');
    }

    /**
     * What each code is for: the email's heading, the line above the code, and what to do if the
     * person didn't ask for it. The code itself never goes in the subject, where lock screens show it.
     */
    private const OTP_PURPOSES = [
        'register' => [
            'subject' => 'Confirm your email for NyZen',
            'heading' => 'Confirm your email',
            'intro' => 'Enter this code in the app to confirm this is your email and carry on opening your NyZen account.',
            'not_you' => 'Someone may have typed your email by mistake. No account opens without this code, so you can ignore this email.',
        ],
        'login' => [
            'subject' => 'Your NyZen log-in code',
            'heading' => 'Your log-in code',
            'intro' => 'Someone, hopefully you, is logging in to your NyZen account. Enter this code in the app to finish.',
            'not_you' => 'They had your password. Change it now in the app (that signs everyone else out) and tell us at security@nyzen.one.',
        ],
        'password_reset' => [
            'subject' => 'Reset your NyZen password',
            'heading' => 'Reset your password',
            'intro' => 'Enter this code in the app to choose a new password. Once it’s changed, every other phone is signed out.',
            'not_you' => 'Your password hasn’t changed, and it won’t without this code. You can ignore this email.',
        ],
        'pin_reset' => [
            'subject' => 'Reset your NyZen PIN',
            'heading' => 'Reset your PIN',
            'intro' => 'Enter this code in the app to choose a new PIN for approving payments.',
            'not_you' => 'Your PIN hasn’t changed, and it won’t without this code. If you didn’t ask, change your password to be safe.',
        ],
        'account_deletion' => [
            'subject' => 'Confirm closing your NyZen account',
            'heading' => 'Close your account',
            'intro' => 'Enter this code on nyzen.one to close your NyZen account. This can’t be undone.',
            'not_you' => 'Your account stays open without this code. Someone may know your email; consider changing your password.',
        ],
    ];

    public function sendOtp(string $email, string $purpose, string $otpCode, int $expiresInSeconds): void
    {
        $minutes = max(1, (int) ceil($expiresInSeconds / 60));
        $words = self::OTP_PURPOSES[$purpose] ?? [
            'subject' => 'Your NyZen verification code',
            'heading' => 'Your verification code',
            'intro' => 'Enter this code in the app to continue.',
            'not_you' => 'Nothing happens without this code, so you can ignore this email.',
        ];

        $html = $this->renderTemplate('emails.otp', [
            'subjectLine' => $words['subject'],
            'heading' => $words['heading'],
            'eyebrow' => 'Verification',
            'preheader' => "Your code works for {$minutes} ".($minutes === 1 ? 'minute' : 'minutes').'. Never share it with anyone.',
            'intro' => $words['intro'],
            'notYou' => $words['not_you'],
            'otpCode' => $otpCode,
            'minutes' => $minutes,
        ]);
        $text = "{$words['heading']}\n\n{$words['intro']}\n\nYour code: {$otpCode}\nIt works for {$minutes} minute(s), once.\n\n"
            ."Didn't ask for this? {$words['not_you']}\n\nNyZen will never ask for your password, PIN or codes.";

        $this->send($email, $words['subject'], $html, $text);
    }

    public function sendWelcome(string $email, string $name): void
    {
        $first = trim((string) strtok(trim($name), ' ')) ?: 'there';
        $brandName = $this->brandName();
        $subject = "Welcome to {$brandName}, {$first}";
        $html = $this->renderTemplate('emails.welcome', [
            'subjectLine' => $subject,
            'heading' => "Welcome, {$first}.",
            'eyebrow' => 'Account open',
            'preheader' => 'Your account is open. Three things to do next, in about five minutes.',
            'name' => $first,
        ]);
        $text = "Welcome to {$brandName}, {$first}. Your account is open.\n\nNext: verify your identity, add money, and turn on fingerprint login.";

        $this->send($email, $subject, $html, $text);
    }

    public function sendSecurityNotice(string $email, string $subject, string $message): void
    {
        $html = $this->renderTemplate('emails.security-notice', [
            'subjectLine' => $subject,
            // "NyZen Password Updated" reads as a heading without the name the band already shows.
            'heading' => preg_replace('/^'.preg_quote($this->brandName(), '/').'\s+/i', '', $subject) ?: $subject,
            'eyebrow' => 'Security',
            'preheader' => $message,
            'messageText' => $message,
        ]);

        $this->send($email, $subject, $html, $message."\n\nWasn't you? Change your password in the app now and write to security@nyzen.one.\n\nCheck your security: ".rtrim($this->appUrl(), '/').'/open/security');
    }

    /**
     * A note to the team (reports, things waiting on someone): plain, with no button for customers.
     *
     * @param  array<string, string>  $details
     */
    public function sendAppNotification(
        string $email,
        string $subject,
        string $title,
        string $message,
        array $details = [],
    ): void {
        $html = $this->renderTemplate('emails.app-notification', [
            'subjectLine' => $subject,
            'heading' => $title,
            'eyebrow' => 'Operations',
            'preheader' => $message,
            'messageText' => $message,
            'details' => $details,
            'button' => null,
            'note' => null,
        ]);

        $this->send($email, $subject, $html, trim($title."\n\n".$message));
    }

    /**
     * A notification to a customer, as NotificationEmail words it.
     *
     * @param  array<string, mixed>  $meta
     */
    public function sendNotification(string $email, string $subject, string $type, string $category, string $title, string $message, array $meta = []): void
    {
        $content = NotificationEmail::build($type, $category, $title, $message, $meta, $this->appUrl());
        $html = $this->renderTemplate('emails.app-notification', [
            'subjectLine' => $subject,
            'heading' => $content['heading'],
            'eyebrow' => $content['eyebrow'],
            'preheader' => $content['intro'],
            'messageText' => $content['intro'],
            'details' => $content['details'],
            'button' => $content['button'],
            'note' => $content['note'],
        ]);

        $lines = [$content['heading'], '', $content['intro']];
        foreach ($content['details'] as $label => $value) {
            $lines[] = "{$label}: {$value}";
        }
        if ($content['note']) {
            $lines[] = '';
            $lines[] = $content['note'];
        }
        if ($content['button']) {
            $lines[] = '';
            $lines[] = "{$content['button']['label']}: {$content['button']['url']}";
        }

        $this->send($email, $subject, $html, implode("\n", $lines));
    }

    /**
     * @param  array<string, mixed>  $summary
     * @param  array<int, array<string, mixed>>  $entries
     */
    public function sendStatementSummary(
        string $email,
        string $recipientName,
        array $summary,
        array $entries = [],
    ): void {
        $periodLabel = trim((string) ($summary['period_label'] ?? 'Monthly Statement')) ?: 'Monthly Statement';
        $brandName = $this->brandName();
        $subject = "{$brandName} {$periodLabel}";
        $html = $this->renderTemplate('emails.statement-summary', [
            'subjectLine' => $subject,
            'heading' => "Your {$periodLabel} statement",
            'eyebrow' => 'Statement',
            'preheader' => 'Opening, money in, money out and closing, at a glance.',
            'recipientName' => trim($recipientName) !== '' ? trim($recipientName) : 'User',
            'periodLabel' => $periodLabel,
            'summary' => $summary,
            'entries' => array_slice($entries, 0, 12),
        ]);

        $text = sprintf(
            '%s - %s. Opening: %s %s, Closing: %s %s, Transactions: %d.',
            $brandName,
            $periodLabel,
            number_format((float) ($summary['opening_balance'] ?? 0), 2, '.', ','),
            strtoupper((string) ($summary['display_currency'] ?? 'USD')),
            number_format((float) ($summary['closing_balance'] ?? 0), 2, '.', ','),
            strtoupper((string) ($summary['display_currency'] ?? 'USD')),
            (int) ($summary['total_transaction_count'] ?? 0),
        );

        $this->send($email, $subject, $html, $text);
    }
}
