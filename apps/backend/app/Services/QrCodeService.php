<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class QrCodeService
{
    private const VERSION = 1;

    private const SCHEME = 'nyzen://pay';

    private const DEFAULT_TTL_SECONDS = 2592000; // 30 days

    private const MAX_NOTE_LENGTH = 200;

    /**
     * @return array{user:User,wallet_id:string,qr_value:string,token:string,expires_at:string,amount:float|null,note:string|null}
     */
    public function buildUserQr(User $user, ?float $amount = null, ?string $note = null): array
    {
        $user = $this->ensureUserIdentity($user);
        $normalizedAmount = $this->normalizeAmount($amount);
        $normalizedNote = $this->normalizeNote($note);
        $qrIdentifier = $this->qrIdentifierForUser($user);

        $issuedAt = time();
        $expiresAt = $issuedAt + self::DEFAULT_TTL_SECONDS;

        $payload = [
            'v' => self::VERSION,
            'sub' => (int) $user->id,
            'wid' => $qrIdentifier,
            'nonce' => (string) $user->qr_nonce,
            'iat' => $issuedAt,
            'exp' => $expiresAt,
        ];

        if ($normalizedAmount !== null) {
            $payload['amount'] = $normalizedAmount;
        }

        if ($normalizedNote !== null) {
            $payload['note'] = $normalizedNote;
        }

        $token = $this->encodeToken($payload);

        return [
            'user' => $user,
            'wallet_id' => $qrIdentifier,
            'qr_value' => self::SCHEME.'?token='.rawurlencode($token),
            'token' => $token,
            'expires_at' => now()->setTimestamp($expiresAt)->toIso8601String(),
            'amount' => $normalizedAmount,
            'note' => $normalizedNote,
        ];
    }

    /**
     * @return array{user:User,wallet_id:string,qr_value:string,token:string,expires_at:string,amount:float|null,note:string|null}
     */
    public function rotateUserQr(User $user): array
    {
        $user = $this->ensureUserIdentity($user);
        $user->forceFill([
            'qr_nonce' => $this->generateNonce(),
        ]);
        $user->save();

        return $this->buildUserQr($user->fresh());
    }

    /**
     * @return array<string,mixed>
     */
    public function scan(User $scanner, string $rawCode): array
    {
        $code = trim($rawCode);
        if ($code === '') {
            throw ValidationException::withMessages([
                'code' => ['QR code is required.'],
            ]);
        }

        $parsed = $this->parseCode($code);
        $recipient = null;
        $amount = null;
        $note = null;
        $expiresAt = null;

        if (($parsed['type'] ?? '') === 'token') {
            $decoded = $this->decodeToken((string) $parsed['token']);
            $recipient = $this->resolveRecipientFromToken($decoded);
            $amount = $this->normalizeAmount(isset($decoded['amount']) ? (float) $decoded['amount'] : null);
            $note = $this->normalizeNote(isset($decoded['note']) ? (string) $decoded['note'] : null);
            $expiresAt = now()->setTimestamp((int) $decoded['exp'])->toIso8601String();
        } elseif (($parsed['type'] ?? '') === 'legacy') {
            $identifier = (string) ($parsed['wallet'] ?? $parsed['identifier'] ?? '');
            $recipient = $this->findUserByIdentifier($identifier);
            $amount = $this->normalizeAmount($this->parseAmountFromMixed($parsed['amount'] ?? null));
            $note = $this->normalizeNote(isset($parsed['note']) ? (string) $parsed['note'] : null);
        } else {
            $identifier = (string) ($parsed['identifier'] ?? '');
            $recipient = $this->findUserByIdentifier($identifier);
        }

        if (! $recipient) {
            throw ValidationException::withMessages([
                'code' => ['No NyZen user found for this QR code.'],
            ]);
        }

        $recipient = $this->ensureUserIdentity($recipient);
        $isSelf = (int) $recipient->id === (int) $scanner->id;

        return [
            'type' => 'wallet_qr',
            'action' => $isSelf ? 'self' : 'transfer',
            'recipient' => [
                'id' => (int) $recipient->id,
                'name' => (string) $recipient->name,
                'username' => $recipient->username ? (string) $recipient->username : null,
                'mobile' => $recipient->phone ? (string) $recipient->phone : null,
                'wallet_id' => $this->qrIdentifierForUser($recipient),
            ],
            'amount' => $amount,
            'note' => $note,
            'expires_at' => $expiresAt,
        ];
    }

    public function ensureUserIdentity(User $user): User
    {
        $changed = false;

        if (trim((string) $user->wallet_id) === '') {
            $user->wallet_id = $this->generateWalletId();
            $changed = true;
        }

        if (trim((string) $user->qr_nonce) === '') {
            $user->qr_nonce = $this->generateNonce();
            $changed = true;
        }

        if ($changed) {
            $user->save();
            $user->refresh();
        }

        return $user;
    }

    /**
     * @return array<string,mixed>
     */
    private function parseCode(string $code): array
    {
        $trimmed = trim($code);

        if (preg_match('/^[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+$/', $trimmed) === 1) {
            return [
                'type' => 'token',
                'token' => $trimmed,
            ];
        }

        $normalized = strtolower($trimmed);
        if (str_starts_with($normalized, 'nyzen://pay?')) {
            $query = parse_url($trimmed, PHP_URL_QUERY);
            parse_str((string) $query, $params);

            $token = trim((string) ($params['token'] ?? ''));
            if ($token !== '') {
                return [
                    'type' => 'token',
                    'token' => $token,
                ];
            }

            $identifier = trim((string) ($params['wid'] ?? $params['wallet'] ?? $params['username'] ?? $params['phone'] ?? ''));

            return [
                'type' => 'legacy',
                'identifier' => $identifier,
                'wallet' => trim((string) ($params['wid'] ?? $params['wallet'] ?? '')),
                'amount' => $params['amount'] ?? null,
                'note' => $params['note'] ?? null,
            ];
        }

        if (str_starts_with($normalized, 'nyzen:request?')) {
            $query = (string) str($trimmed)->after('?');
            parse_str($query, $params);

            return [
                'type' => 'legacy',
                'identifier' => trim((string) ($params['wallet'] ?? $params['wid'] ?? '')),
                'wallet' => trim((string) ($params['wallet'] ?? $params['wid'] ?? '')),
                'amount' => $params['amount'] ?? null,
                'note' => $params['note'] ?? null,
            ];
        }

        return [
            'type' => 'identifier',
            'identifier' => $trimmed,
        ];
    }

    /**
     * @param  array<string,mixed>  $payload
     */
    private function resolveRecipientFromToken(array $payload): ?User
    {
        $sub = isset($payload['sub']) ? (int) $payload['sub'] : 0;
        $tokenIdentifier = trim((string) ($payload['wid'] ?? ''));
        $nonce = trim((string) ($payload['nonce'] ?? ''));

        if ($sub <= 0 || $tokenIdentifier === '' || $nonce === '') {
            throw ValidationException::withMessages([
                'code' => ['QR token payload is invalid.'],
            ]);
        }

        $user = User::query()->where('id', $sub)->first();

        if (! $user) {
            throw ValidationException::withMessages([
                'code' => ['QR token does not match any active user.'],
            ]);
        }

        $user = $this->ensureUserIdentity($user);
        if (! $this->tokenIdentifierMatchesUser($tokenIdentifier, $user)) {
            throw ValidationException::withMessages([
                'code' => ['QR token does not match current wallet identity.'],
            ]);
        }

        if (! hash_equals((string) $user->qr_nonce, $nonce)) {
            throw ValidationException::withMessages([
                'code' => ['QR token has been revoked. Please request a new QR.'],
            ]);
        }

        return $user;
    }

    private function findUserByIdentifier(string $identifier): ?User
    {
        $value = trim($identifier);
        if ($value === '') {
            return null;
        }

        $email = strtolower($value);
        $username = strtolower(ltrim($value, '@'));
        $plainPhone = $this->digitsOnly($value);
        $walletId = strtoupper($value);

        return User::query()
            ->where(function ($builder) use ($email, $username, $value, $plainPhone, $walletId): void {
                $builder->where('wallet_id', $walletId)
                    ->orWhere('email', $email)
                    ->orWhereRaw('LOWER(username) = ?', [$username])
                    ->orWhere('phone', $value);

                if ($plainPhone !== '') {
                    $builder->orWhereRaw(
                        "REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(phone, '+', ''), ' ', ''), '-', ''), '(', ''), ')', '') = ?",
                        [$plainPhone],
                    );
                }
            })
            ->first();
    }

    private function qrIdentifierForUser(User $user): string
    {
        $phone = trim((string) $user->phone);
        if ($phone !== '') {
            return $phone;
        }

        return (string) $user->wallet_id;
    }

    private function identifiersMatch(string $left, string $right): bool
    {
        $normalizedLeft = $this->normalizeIdentifierForCompare($left);
        $normalizedRight = $this->normalizeIdentifierForCompare($right);

        return $normalizedLeft !== '' && hash_equals($normalizedLeft, $normalizedRight);
    }

    private function tokenIdentifierMatchesUser(string $tokenIdentifier, User $user): bool
    {
        $phone = trim((string) $user->phone);
        $walletId = trim((string) $user->wallet_id);

        if ($phone !== '' && $this->identifiersMatch($tokenIdentifier, $phone)) {
            return true;
        }

        if ($walletId !== '' && $this->identifiersMatch($tokenIdentifier, $walletId)) {
            return true;
        }

        return false;
    }

    private function normalizeIdentifierForCompare(string $value): string
    {
        $trimmed = trim($value);
        if ($trimmed === '') {
            return '';
        }

        if (str_starts_with($trimmed, '+') || preg_match('/^[0-9\-\s\(\)]+$/', $trimmed) === 1) {
            return $this->digitsOnly($trimmed);
        }

        return strtolower($trimmed);
    }

    private function digitsOnly(string $value): string
    {
        return preg_replace('/\D+/', '', $value) ?? '';
    }

    /**
     * @return array<string,mixed>
     */
    private function decodeToken(string $token): array
    {
        $parts = explode('.', $token, 2);
        if (count($parts) !== 2) {
            throw ValidationException::withMessages([
                'code' => ['QR token format is invalid.'],
            ]);
        }

        [$payloadPart, $signaturePart] = $parts;
        if ($payloadPart === '' || $signaturePart === '') {
            throw ValidationException::withMessages([
                'code' => ['QR token format is invalid.'],
            ]);
        }

        $expectedSignature = $this->base64UrlEncode(hash_hmac('sha256', $payloadPart, $this->signingKey(), true));
        if (! hash_equals($expectedSignature, $signaturePart)) {
            throw ValidationException::withMessages([
                'code' => ['QR token signature is invalid.'],
            ]);
        }

        $payloadJson = $this->base64UrlDecode($payloadPart);
        $payload = json_decode($payloadJson, true);
        if (! is_array($payload)) {
            throw ValidationException::withMessages([
                'code' => ['QR token payload is invalid.'],
            ]);
        }

        if ((int) ($payload['v'] ?? 0) !== self::VERSION) {
            throw ValidationException::withMessages([
                'code' => ['Unsupported QR token version.'],
            ]);
        }

        $exp = (int) ($payload['exp'] ?? 0);
        if ($exp <= 0 || $exp < time()) {
            throw ValidationException::withMessages([
                'code' => ['QR token has expired.'],
            ]);
        }

        return $payload;
    }

    /**
     * @param  array<string,mixed>  $payload
     */
    private function encodeToken(array $payload): string
    {
        $json = json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        if ($json === false) {
            throw ValidationException::withMessages([
                'code' => ['Unable to generate QR token payload.'],
            ]);
        }

        $payloadPart = $this->base64UrlEncode($json);
        $signaturePart = $this->base64UrlEncode(
            hash_hmac('sha256', $payloadPart, $this->signingKey(), true),
        );

        return $payloadPart.'.'.$signaturePart;
    }

    private function base64UrlEncode(string $value): string
    {
        return rtrim(strtr(base64_encode($value), '+/', '-_'), '=');
    }

    private function base64UrlDecode(string $value): string
    {
        $remainder = strlen($value) % 4;
        if ($remainder > 0) {
            $value .= str_repeat('=', 4 - $remainder);
        }

        $decoded = base64_decode(strtr($value, '-_', '+/'), true);
        if ($decoded === false) {
            throw ValidationException::withMessages([
                'code' => ['Unable to decode QR token payload.'],
            ]);
        }

        return $decoded;
    }

    private function signingKey(): string
    {
        $raw = (string) config('app.key', '');
        if (str_starts_with($raw, 'base64:')) {
            $decoded = base64_decode((string) str($raw)->after('base64:'), true);
            if ($decoded !== false) {
                return $decoded.'|nyzen-qr';
            }
        }

        return $raw.'|nyzen-qr';
    }

    private function generateWalletId(): string
    {
        for ($attempt = 0; $attempt < 20; $attempt++) {
            $candidate = 'NYZ'.strtoupper(Str::random(9));
            $exists = User::query()->where('wallet_id', $candidate)->exists();
            if (! $exists) {
                return $candidate;
            }
        }

        throw ValidationException::withMessages([
            'code' => ['Unable to generate wallet QR identity. Please retry.'],
        ]);
    }

    private function generateNonce(): string
    {
        return Str::random(48);
    }

    private function normalizeAmount(?float $amount): ?float
    {
        if ($amount === null) {
            return null;
        }

        if (! is_finite($amount) || $amount <= 0) {
            return null;
        }

        return round($amount, 2);
    }

    private function parseAmountFromMixed(mixed $value): ?float
    {
        if ($value === null) {
            return null;
        }

        if (is_numeric($value)) {
            return (float) $value;
        }

        $text = trim((string) $value);
        if ($text === '') {
            return null;
        }

        $text = str_replace(',', '', $text);
        if (! is_numeric($text)) {
            return null;
        }

        return (float) $text;
    }

    private function normalizeNote(?string $note): ?string
    {
        $trimmed = trim((string) $note);
        if ($trimmed === '') {
            return null;
        }

        return mb_substr($trimmed, 0, self::MAX_NOTE_LENGTH);
    }
}
