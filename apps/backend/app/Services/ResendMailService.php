<?php

namespace App\Services;

use App\Models\ProviderSetting;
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

    public function sendOtp(string $email, string $purpose, string $otpCode, int $expiresInSeconds): void
    {
        $minutes = max(1, (int) ceil($expiresInSeconds / 60));
        $purposeLabel = match ($purpose) {
            'register' => 'Account Registration',
            'password_reset' => 'Password Reset',
            'pin_reset' => 'PIN Reset',
            'account_deletion' => 'Account Closure',
            default => 'Verification',
        };

        $brandName = $this->brandName();
        $subject = "{$brandName} {$purposeLabel} OTP";
        $html = $this->renderTemplate('emails.otp', [
            'subjectLine' => $subject,
            'purposeLabel' => $purposeLabel,
            'otpCode' => $otpCode,
            'minutes' => $minutes,
        ]);
        $text = "{$brandName} {$purposeLabel} OTP: {$otpCode}. Expires in {$minutes} minute(s).";

        $this->send($email, $subject, $html, $text);
    }

    public function sendWelcome(string $email, string $name): void
    {
        $safeName = trim($name) !== '' ? trim($name) : 'User';
        $brandName = $this->brandName();
        $subject = "Welcome to {$brandName}";
        $html = $this->renderTemplate('emails.welcome', [
            'subjectLine' => $subject,
            'name' => $safeName,
        ]);
        $text = "Welcome to {$brandName}, {$safeName}. Your account is now active.";

        $this->send($email, $subject, $html, $text);
    }

    public function sendSecurityNotice(string $email, string $subject, string $message): void
    {
        $html = $this->renderTemplate('emails.security-notice', [
            'subjectLine' => $subject,
            'messageText' => $message,
        ]);

        $this->send($email, $subject, $html, $message);
    }

    /**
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
            'titleLine' => $title,
            'messageText' => $message,
            'details' => $details,
        ]);

        $text = trim($title."\n\n".$message);
        $this->send($email, $subject, $html, $text);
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
