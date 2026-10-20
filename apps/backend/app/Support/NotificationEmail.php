<?php

namespace App\Support;

use Illuminate\Support\Carbon;

/**
 * What a notification looks like as an email: the label in the band, the heading, the words, a
 * few plain details (never internal codes), and the one button that takes the person to the
 * right place in the app. Push and in-app keep their own short words; email can say a little more.
 */
final class NotificationEmail
{
    /**
     * @param  array<string, mixed>  $meta
     * @return array{eyebrow:string,heading:string,intro:string,details:array<string,string>,button:array{label:string,url:string}|null,note:string|null}
     */
    public static function build(string $type, string $category, string $title, string $message, array $meta, string $site): array
    {
        $site = rtrim($site, '/');
        $type = strtolower($type);
        $currency = strtoupper((string) ($meta['currency'] ?? ''));
        $open = fn (string $path): string => $site.'/open/'.ltrim($path, '/');

        $email = [
            'eyebrow' => self::eyebrow($type, $category, $meta),
            'heading' => $title,
            'intro' => $message,
            'details' => self::details($type, $meta),
            'button' => self::button($type, $category, $meta, $open),
            'note' => null,
        ];

        // Words that read better in an email than the short push line.
        return array_merge($email, match (true) {
            $type === 'bank_account_created' => [
                'heading' => "Your {$currency} account details are ready",
                'intro' => "You can now get paid in {$currency} by bank transfer, straight into your {$currency} balance. "
                    .'Share the details with your employer or clients from the app.',
            ],
            $type === 'kyc_approved' => [
                'heading' => 'You’re verified',
                'intro' => 'Thanks for verifying your identity. Cards, account details and higher limits are now open to you.',
            ],
            $type === 'kyc_rejected' => [
                'heading' => 'We couldn’t verify you yet',
                'intro' => $message,
                'note' => 'It usually comes down to a blurry photo or a document that’s cut off. Try again in good light, with the whole document in the frame.',
            ],
            $type === 'kyc_escalated' => [
                'heading' => 'Your verification needs a closer look',
                'intro' => 'Someone from our team is checking your documents by hand. It usually takes less than a day, and there’s nothing you need to do. We’ll email you as soon as it’s done.',
            ],
            $type === 'virtual_card_canceled' => [
                'heading' => 'Your card is closed',
                'intro' => 'The card can’t be used any more. Any money left on it has gone back to your balance.',
            ],
            $type === 'privacy_data_export' => [
                'heading' => 'We’re preparing your data',
                'intro' => 'We got your request for a copy of your data. We’ll send it to this email address once it’s ready, usually within a few days.',
            ],
            default => [],
        });
    }

    /** One or two words for the band at the top: what the email is about. */
    private static function eyebrow(string $type, string $category, array $meta): string
    {
        return match (true) {
            $category === 'security' || in_array($type, ['login', 'password_updated', 'pin_updated', 'trusted_device_added'], true) => 'Security',
            str_starts_with($type, 'kyc') => 'Verification',
            str_starts_with($type, 'bank_account') => 'Account details',
            str_contains($type, 'card') || isset($meta['card_id']) => 'Cards',
            str_starts_with($type, 'request_') => 'Requests',
            str_starts_with($type, 'statement') => 'Statements',
            str_starts_with($type, 'usdt') => 'Stablecoins',
            $category === 'transactions' => 'Payments',
            default => 'Your account',
        };
    }

    /**
     * The few facts worth seeing at a glance, in plain words.
     *
     * @param  array<string, mixed>  $meta
     * @return array<string, string>
     */
    private static function details(string $type, array $meta): array
    {
        $details = [];
        $currency = strtoupper((string) ($meta['currency'] ?? ''));

        if (isset($meta['amount']) && $currency !== '' && (float) $meta['amount'] > 0) {
            $details['Amount'] = self::money((float) $meta['amount'], $currency);
        }
        if (isset($meta['fee']) && (float) $meta['fee'] > 0 && $currency !== '') {
            $details['Fee'] = self::money((float) $meta['fee'], $currency);
        }

        $counterparty = trim((string) ($meta['counterparty_name'] ?? data_get($meta, 'counterparty.name', '')));
        if ($counterparty !== '' && strcasecmp($counterparty, 'NyZen') !== 0 && ! str_starts_with($counterparty, 'NyZen ')) {
            $details[strtolower((string) ($meta['direction'] ?? '')) === 'credit' ? 'From' : 'To'] = $counterparty;
        }

        $last4 = trim((string) ($meta['card_last4'] ?? $meta['last4'] ?? ''));
        if ($last4 !== '') {
            $details['Card'] = '•••• '.substr($last4, -4);
        }

        $status = self::statusWords(strtolower((string) ($meta['status'] ?? '')));
        if ($status !== null) {
            $details['Status'] = $status;
        }

        $details['Date'] = Carbon::now()
            ->setTimezone((string) config('app.display_timezone', 'Asia/Dhaka'))
            ->format('j M Y, g:i A');

        $reference = trim((string) ($meta['reference'] ?? ''));
        if ($reference !== '') {
            $details['Reference'] = $reference;
        }

        // An account or a verification has no amount or date worth a table on its own.
        return count($details) === 1 ? [] : $details;
    }

    /** Only states the person needs told; a finished payment needs no "Status: completed". */
    private static function statusWords(string $status): ?string
    {
        return match ($status) {
            'pending', 'processing', 'submitted', 'queued', 'sending' => 'Being processed',
            'failed', 'declined', 'rejected' => 'Didn’t go through',
            'refunded', 'reversed' => 'Refunded',
            'payment_due' => 'Payment due',
            'suspended' => 'Paused',
            default => null,
        };
    }

    /**
     * Where the button goes: the screen in the app the email is about.
     *
     * @param  array<string, mixed>  $meta
     * @param  callable(string): string  $open
     * @return array{label:string,url:string}
     */
    private static function button(string $type, string $category, array $meta, callable $open): array
    {
        $currency = strtoupper((string) ($meta['currency'] ?? 'USD')) ?: 'USD';
        $cardId = trim((string) ($meta['card_id'] ?? $meta['virtual_card_id'] ?? ''));
        $reference = trim((string) ($meta['reference'] ?? ''));

        [$label, $path] = match (true) {
            str_starts_with($type, 'bank_account') => in_array($type, ['bank_account_payment_due', 'bank_account_payment_reminder', 'bank_account_suspended'], true)
                ? ['Pay the monthly fee', "account-details/{$currency}"]
                : ['See your account details', "account-details/{$currency}"],
            $type === 'kyc_rejected' => ['Try again', 'verify'],
            str_starts_with($type, 'kyc') => ['Open NyZen', 'home'],
            $category === 'security' || in_array($type, ['login', 'password_updated', 'pin_updated', 'trusted_device_added'], true) => ['Check your security', 'security'],
            str_contains($type, 'card') => $cardId !== '' ? ['View your card', "cards/{$cardId}"] : ['View your cards', 'cards'],
            $type === 'request_received' => ['See the request', 'requests/received'],
            str_starts_with($type, 'request_') => ['See your requests', 'requests'],
            str_starts_with($type, 'statement') => ['See your statements', 'statements'],
            $type === 'privacy_data_export' => ['Privacy settings', 'privacy'],
            $reference !== '' => ['See the details', 'transactions/'.rawurlencode($reference)],
            default => ['Open NyZen', 'home'],
        };

        return ['label' => $label, 'url' => $open($path)];
    }

    /** "$12.00", "৳1,200.00" or "12.00 USDT". */
    public static function money(float $amount, string $currency): string
    {
        $value = number_format(abs($amount), 2);

        return match (strtoupper($currency)) {
            'USD' => '$'.$value,
            'BDT' => '৳'.$value,
            default => $value.' '.strtoupper($currency),
        };
    }
}
