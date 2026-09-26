<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ContactMessage;
use App\Models\PaymentLink;
use App\Models\StatementIssue;
use App\Models\User;
use App\Services\ResendMailService;
use App\Support\AccountClosure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * What the website shows to people who are not signed in: a payment link someone shared, the
 * check of a NyZen statement, and closing an account from the web.
 */
class PublicPagesController extends Controller
{
    private const DELETION_CODE_SECONDS = 600;

    private const DELETION_MAX_ATTEMPTS = 5;

    /** A payment link as a stranger sees it: who is asking and for what, nothing more. */
    public function payLink(string $slug): JsonResponse
    {
        $link = PaymentLink::query()->with('user')->where('slug', $slug)->firstOrFail();
        $owner = $link->user;

        return response()->json([
            'payment_link' => [
                'slug' => $link->slug,
                'amount' => $link->amount !== null ? (float) $link->amount : null,
                'currency' => $link->currency,
                'note' => $link->note,
                'status' => $link->currentStatus(),
                'expires_at' => $link->expires_at?->toIso8601String(),
                'payee' => [
                    // A first name and initial is enough to recognise who is asking.
                    'name' => $owner instanceof User ? $this->shortName((string) $owner->name) : 'A NyZen user',
                    'username' => $owner?->username,
                ],
            ],
        ]);
    }

    /** Whether a statement's number and seal match one NyZen issued, and what it said. */
    public function verifyStatement(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'no' => ['required', 'string', 'max:32'],
            'seal' => ['required', 'string', 'max:64'],
        ]);

        $issue = StatementIssue::query()->with('user')->where('statement_no', strtoupper(trim((string) $validated['no'])))->first();
        $seal = strtoupper(preg_replace('/\s+/', '', (string) $validated['seal']) ?? '');

        if (! $issue instanceof StatementIssue || ! hash_equals($issue->seal, $seal)) {
            return response()->json(['valid' => false]);
        }

        return response()->json([
            'valid' => true,
            'statement' => [
                'statement_no' => $issue->statement_no,
                'holder' => $issue->user instanceof User ? $this->maskedName((string) $issue->user->name) : null,
                'currency' => $issue->currency,
                'period_start' => $issue->period_start->toDateString(),
                'period_end' => $issue->period_end->toDateString(),
                'opening_balance' => (float) $issue->opening_balance,
                'closing_balance' => (float) $issue->closing_balance,
                'money_in' => (float) $issue->money_in,
                'money_out' => (float) $issue->money_out,
                'transaction_count' => $issue->transaction_count,
                'issued_at' => $issue->created_at?->toIso8601String(),
            ],
        ]);
    }

    /**
     * Starts closing an account from the web: a code goes to the account's email. The answer is
     * the same whether or not the email has an account, so nobody learns who is a customer.
     */
    public function accountDeletionStart(Request $request, ResendMailService $mail): JsonResponse
    {
        $validated = $request->validate(['email' => ['required', 'email', 'max:190']]);
        $email = strtolower(trim((string) $validated['email']));
        $requestId = (string) Str::uuid();

        $user = User::query()->where('email', $email)->first();
        if ($user instanceof User && $user->account_status !== 'disabled') {
            $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
            Cache::put('account-deletion:'.$requestId, [
                'user_id' => $user->id,
                'email' => $email,
                'code_hash' => hash('sha256', $code),
                'attempts' => 0,
            ], now()->addSeconds(self::DELETION_CODE_SECONDS));

            try {
                $mail->sendOtp($email, 'account_deletion', $code, self::DELETION_CODE_SECONDS);
            } catch (\Throwable) {
                // The page says a code was sent if the address has an account; a failed send
                // simply means asking again.
            }
        }

        return response()->json([
            'request_id' => $requestId,
            'expires_in_seconds' => self::DELETION_CODE_SECONDS,
        ]);
    }

    public function accountDeletionConfirm(Request $request, AccountClosure $closure): JsonResponse
    {
        $validated = $request->validate([
            'request_id' => ['required', 'uuid'],
            'email' => ['required', 'email', 'max:190'],
            'code' => ['required', 'digits:6'],
            'reason' => ['nullable', 'string', 'max:190'],
        ]);

        $key = 'account-deletion:'.$validated['request_id'];
        $state = Cache::get($key);
        $email = strtolower(trim((string) $validated['email']));
        if (! is_array($state) || ! hash_equals((string) $state['email'], $email)) {
            throw ValidationException::withMessages(['code' => ['This code is not valid or has expired. Ask for a new one.']]);
        }

        if (! hash_equals((string) $state['code_hash'], hash('sha256', (string) $validated['code']))) {
            $state['attempts'] = (int) $state['attempts'] + 1;
            if ($state['attempts'] >= self::DELETION_MAX_ATTEMPTS) {
                Cache::forget($key);
            } else {
                Cache::put($key, $state, now()->addSeconds(self::DELETION_CODE_SECONDS));
            }

            throw ValidationException::withMessages(['code' => ['That code is not right.']]);
        }

        $user = User::query()->find((int) $state['user_id']);
        if (! $user instanceof User) {
            Cache::forget($key);
            throw ValidationException::withMessages(['code' => ['This code is not valid or has expired. Ask for a new one.']]);
        }

        $closure->close($user, $validated['reason'] ?? null, 'web');
        Cache::forget($key);

        return response()->json(['closed' => true]);
    }

    /**
     * A message from the website's contact form: kept, then announced to the team's inbox with a
     * reply-to of the sender. A hidden field catches the bots that fill in everything.
     */
    public function contact(Request $request, ResendMailService $mail): JsonResponse
    {
        $validated = $request->validate([
            'topic' => ['required', 'string', 'in:'.implode(',', ContactMessage::TOPICS)],
            'name' => ['nullable', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:190'],
            'message' => ['required', 'string', 'min:10', 'max:3000'],
            'website' => ['nullable', 'string', 'max:0'],
        ], [
            'message.min' => 'Tell us a little more, at least a sentence.',
            'website.max' => 'Something went wrong. Please try again.',
        ]);

        $message = ContactMessage::query()->create([
            'topic' => $validated['topic'],
            'name' => isset($validated['name']) ? trim((string) $validated['name']) : null,
            'email' => strtolower(trim((string) $validated['email'])),
            'message' => trim((string) $validated['message']),
            'ip' => $request->ip(),
        ]);

        $inbox = (string) config('services.site.contact_inbox', 'hello@nyzen.one');
        $from = $message->name ? "{$message->name} <{$message->email}>" : $message->email;
        $subject = "[Contact · {$message->topic}] ".($message->name ?: $message->email);
        $text = "From: {$from}\nTopic: {$message->topic}\nMessage #{$message->id}\n\n{$message->message}";
        try {
            $mail->send($inbox, $subject, nl2br(e($text)), $text);
        } catch (\Throwable) {
            // The message is saved; the team sees it even if this email doesn't go out.
        }

        return response()->json(['received' => true, 'reference' => 'C-'.str_pad((string) $message->id, 6, '0', STR_PAD_LEFT)], 201);
    }

    private function shortName(string $name): string
    {
        $parts = preg_split('/\s+/', trim($name)) ?: [];
        $first = $parts[0] ?? 'NyZen';
        $last = count($parts) > 1 ? ' '.mb_strtoupper(mb_substr((string) end($parts), 0, 1)).'.' : '';

        return $first.$last;
    }

    /** "Mopara Ayat" as "M***** A***": enough to match a paper, not to read a name off it. */
    private function maskedName(string $name): string
    {
        return collect(preg_split('/\s+/', trim($name)) ?: [])
            ->filter()
            ->map(fn (string $part) => mb_substr($part, 0, 1).str_repeat('*', max(mb_strlen($part) - 1, 2)))
            ->implode(' ');
    }
}
