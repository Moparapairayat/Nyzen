<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\TransactionPinPolicy;
use App\Models\User;
use App\Models\UserNotificationSetting;
use App\Models\UserSecuritySetting;
use App\Services\ResendMailService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\PersonalAccessToken;

class AuthLegacyController extends Controller
{
    private const LOGIN_CHALLENGE_SECONDS = 300;

    private const QUICK_OTP_SECONDS = 300;

    private const REFRESH_TOKEN_SECONDS = 2592000; // 30 days

    public function __construct(private readonly ResendMailService $mailService) {}

    public function loginStart(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'email', 'max:190'],
            'password' => ['required', 'string'],
        ]);

        $email = strtolower(trim((string) $validated['email']));
        $user = User::query()->where('email', $email)->first();
        if (! $user || ! Hash::check((string) $validated['password'], (string) $user->password)) {
            throw ValidationException::withMessages([
                'email' => ['The provided credentials are incorrect.'],
            ]);
        }

        if ((string) $user->account_status !== 'active') {
            return response()->json([
                'message' => 'Your account is not active.',
            ], 403);
        }

        $challengeId = (string) Str::uuid();
        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        Cache::put(
            $this->loginChallengeKey($challengeId),
            [
                'user_id' => $user->id,
                'email' => $email,
                'otp_hash' => hash('sha256', $code),
                'email_verified' => false,
                'expires_at' => now()->addSeconds(self::LOGIN_CHALLENGE_SECONDS)->timestamp,
            ],
            now()->addSeconds(self::LOGIN_CHALLENGE_SECONDS),
        );

        try {
            $this->mailService->sendOtp($email, 'login', $code, self::LOGIN_CHALLENGE_SECONDS);
        } catch (\Throwable) {
            // Keep login challenge resilient if provider has temporary outage.
        }

        return response()->json([
            'challenge_id' => $challengeId,
            'email' => $email,
            'expires_in_seconds' => self::LOGIN_CHALLENGE_SECONDS,
            'resend_in_seconds' => 30,
            'remaining_resends' => 5,
            'remaining_attempts' => 5,
            'next_step' => 'email_otp',
        ]);
    }

    public function loginVerifyEmailOtp(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'challenge_id' => ['required', 'string', 'max:80'],
            'code' => ['required', 'digits:6'],
        ]);

        $state = $this->loadLoginChallenge((string) $validated['challenge_id']);
        $candidate = hash('sha256', trim((string) $validated['code']));
        if (! hash_equals((string) ($state['otp_hash'] ?? ''), $candidate)) {
            throw ValidationException::withMessages([
                'code' => ['The OTP code is incorrect.'],
            ]);
        }

        $state['email_verified'] = true;
        $this->saveLoginChallenge((string) $validated['challenge_id'], $state);

        return response()->json([
            'challenge_id' => (string) $validated['challenge_id'],
            'next_step' => 'pin',
            'expires_in_seconds' => max(1, ((int) ($state['expires_at'] ?? time())) - time()),
        ]);
    }

    public function loginResendEmailOtp(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'challenge_id' => ['required', 'string', 'max:80'],
        ]);

        $state = $this->loadLoginChallenge((string) $validated['challenge_id']);
        $email = strtolower(trim((string) ($state['email'] ?? '')));
        if ($email === '') {
            throw ValidationException::withMessages([
                'challenge_id' => ['Challenge is invalid.'],
            ]);
        }

        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        $state['otp_hash'] = hash('sha256', $code);
        $this->saveLoginChallenge((string) $validated['challenge_id'], $state);

        try {
            $this->mailService->sendOtp($email, 'login', $code, self::LOGIN_CHALLENGE_SECONDS);
        } catch (\Throwable) {
            // Keep resend resilient if provider has temporary outage.
        }

        return response()->json([
            'challenge_id' => (string) $validated['challenge_id'],
            'email' => $email,
            'expires_in_seconds' => max(1, ((int) ($state['expires_at'] ?? time())) - time()),
            'resend_in_seconds' => 30,
            'remaining_resends' => 5,
            'remaining_attempts' => 5,
            'next_step' => 'email_otp',
        ]);
    }

    public function loginVerifyPin(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'challenge_id' => ['required', 'string', 'max:80'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
        ]);

        $state = $this->loadLoginChallenge((string) $validated['challenge_id']);
        $user = User::query()->find($state['user_id'] ?? 0);
        if (! $user) {
            throw ValidationException::withMessages([
                'challenge_id' => ['Challenge is invalid or expired.'],
            ]);
        }

        if ((bool) ($state['email_verified'] ?? false) !== true) {
            throw ValidationException::withMessages([
                'challenge_id' => ['Email verification is required before PIN verification.'],
            ]);
        }

        if ($user->transaction_pin && ! Hash::check((string) $validated['pin'], (string) $user->transaction_pin)) {
            throw ValidationException::withMessages([
                'pin' => ['Invalid transaction pin.'],
            ]);
        }

        Cache::forget($this->loginChallengeKey((string) $validated['challenge_id']));
        $user->update(['last_login_at' => now()]);

        return response()->json($this->createAuthPayload($user));
    }

    public function refreshSession(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'refresh_token' => ['required', 'string', 'min:20'],
        ]);

        $state = Cache::get($this->refreshTokenKey((string) $validated['refresh_token']));
        if (! is_array($state) || empty($state['user_id'])) {
            throw ValidationException::withMessages([
                'refresh_token' => ['Refresh token is invalid or expired.'],
            ]);
        }

        $user = User::query()->find((int) $state['user_id']);
        if (! $user) {
            throw ValidationException::withMessages([
                'refresh_token' => ['Account not found.'],
            ]);
        }

        Cache::forget($this->refreshTokenKey((string) $validated['refresh_token']));

        return response()->json($this->createAuthPayload($user));
    }

    public function securityStatus(Request $request): JsonResponse
    {
        $user = $request->user();
        $biometricEnabled = (bool) ($user->biometric_enabled ?? false);
        $security = UserSecuritySetting::query()->firstOrCreate(
            ['user_id' => $user->id],
            ['two_factor_enabled' => false],
        );
        $notification = UserNotificationSetting::query()->firstOrCreate(
            ['user_id' => $user->id],
            [
                'push_enabled' => true,
                'email_enabled' => true,
                'sms_enabled' => false,
                'marketing_enabled' => true,
                'login_alerts' => true,
                'transaction_alerts' => true,
                'promo_alerts' => false,
            ],
        );

        return response()->json([
            'has_transaction_pin' => ! empty($user->transaction_pin),
            'biometric_enabled' => $biometricEnabled,
            'two_factor_enabled' => (bool) ($security->two_factor_enabled ?? false),
            'login_alerts' => (bool) ($notification->login_alerts ?? true),
        ]);
    }

    public function securityChangePassword(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'current_password' => ['required', 'string'],
            'new_password' => ['required', 'string', 'min:8'],
        ]);

        $user = $request->user();
        if (! Hash::check((string) $validated['current_password'], (string) $user->password)) {
            throw ValidationException::withMessages([
                'current_password' => ['Current password is incorrect.'],
            ]);
        }

        $user->update([
            'password' => (string) $validated['new_password'],
        ]);

        return response()->json([
            'ok' => true,
        ]);
    }

    public function securityChangePin(Request $request): JsonResponse
    {
        $policy = TransactionPinPolicy::current();
        $min = max(4, (int) $policy->min_length);
        $max = max($min, (int) $policy->max_length);
        $regex = sprintf('/^\\d{%d,%d}$/', $min, $max);

        $validated = $request->validate([
            'current_pin' => ['required', 'string', 'regex:'.$regex],
            'new_pin' => ['required', 'string', 'regex:'.$regex],
        ]);

        $user = $request->user();
        if ($user->transaction_pin && ! Hash::check((string) $validated['current_pin'], (string) $user->transaction_pin)) {
            throw ValidationException::withMessages([
                'current_pin' => ['Current PIN is incorrect.'],
            ]);
        }

        $user->update([
            'transaction_pin' => (string) $validated['new_pin'],
        ]);

        return response()->json([
            'ok' => true,
        ]);
    }

    public function securityBiometric(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'enabled' => ['required', 'boolean'],
        ]);

        /** @var User $user */
        $user = $request->user();
        $enabled = (bool) $validated['enabled'];

        $user->forceFill([
            'biometric_enabled' => $enabled,
        ])->save();

        return response()->json([
            'biometric_enabled' => $enabled,
        ]);
    }

    public function securityTwoFactor(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'enabled' => ['required', 'boolean'],
        ]);

        $setting = UserSecuritySetting::query()->firstOrCreate(
            ['user_id' => $request->user()->id],
            ['two_factor_enabled' => false],
        );

        $setting->forceFill([
            'two_factor_enabled' => (bool) $validated['enabled'],
        ])->save();

        return response()->json([
            'two_factor_enabled' => (bool) $setting->two_factor_enabled,
        ]);
    }

    public function authentication(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['nullable', 'email', 'max:190'],
            'phone' => ['nullable', 'string', 'max:25'],
            'mobile_number' => ['nullable', 'string', 'max:25'],
            'channel' => ['nullable', 'in:sms,email,whatsapp'],
        ]);

        $channel = (string) ($validated['channel'] ?? 'email');
        $identifier = strtolower(trim((string) ($validated['email'] ?? '')));
        if ($identifier === '') {
            $identifier = trim((string) ($validated['phone'] ?? $validated['mobile_number'] ?? ''));
        }
        if ($identifier === '') {
            throw ValidationException::withMessages([
                'email' => ['Email or phone is required.'],
            ]);
        }

        $user = $this->resolveUserByIdentifier($identifier);
        $otp = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        Cache::put(
            $this->quickOtpKey($identifier),
            [
                'user_id' => $user?->id,
                'token_hash' => hash('sha256', $otp),
                'identifier' => $identifier,
                'channel' => $channel,
                'expires_at' => now()->addSeconds(self::QUICK_OTP_SECONDS)->timestamp,
            ],
            now()->addSeconds(self::QUICK_OTP_SECONDS),
        );

        if ($channel === 'email' && str_contains($identifier, '@')) {
            try {
                $this->mailService->sendOtp($identifier, 'authentication', $otp, self::QUICK_OTP_SECONDS);
            } catch (\Throwable) {
                // Keep auth challenge resilient if provider has temporary outage.
            }
        }

        return response()->json([
            'sent_to' => $identifier,
            'channel' => $channel,
        ]);
    }

    public function verifyOtp(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['nullable', 'email', 'max:190'],
            'phone' => ['nullable', 'string', 'max:25'],
            'mobile_number' => ['nullable', 'string', 'max:25'],
            'token' => ['required', 'digits:6'],
        ]);

        $identifier = strtolower(trim((string) ($validated['email'] ?? '')));
        if ($identifier === '') {
            $identifier = trim((string) ($validated['phone'] ?? $validated['mobile_number'] ?? ''));
        }
        if ($identifier === '') {
            throw ValidationException::withMessages([
                'email' => ['Email or phone is required.'],
            ]);
        }

        $state = Cache::get($this->quickOtpKey($identifier));
        if (! is_array($state)) {
            throw ValidationException::withMessages([
                'token' => ['OTP is invalid or expired.'],
            ]);
        }

        $candidate = hash('sha256', trim((string) $validated['token']));
        if (! hash_equals((string) ($state['token_hash'] ?? ''), $candidate)) {
            throw ValidationException::withMessages([
                'token' => ['The OTP code is incorrect.'],
            ]);
        }

        Cache::forget($this->quickOtpKey($identifier));
        $user = User::query()->find((int) ($state['user_id'] ?? 0));
        if (! $user) {
            throw ValidationException::withMessages([
                'token' => ['Account not found for this OTP challenge.'],
            ]);
        }

        return response()->json($this->createAuthPayload($user));
    }

    public function checkToken(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'token' => ['required', 'string', 'min:10'],
        ]);

        $tokenValue = trim((string) $validated['token']);
        $accessToken = PersonalAccessToken::findToken($tokenValue);
        if (! $accessToken || ! $accessToken->tokenable instanceof User) {
            throw ValidationException::withMessages([
                'token' => ['Token is invalid.'],
            ]);
        }

        /** @var User $user */
        $user = $accessToken->tokenable;

        return response()->json([
            'token' => $tokenValue,
            'user' => $user->load('wallet'),
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function createAuthPayload(User $user): array
    {
        $accessToken = $user->createToken('mobile')->plainTextToken;
        $refreshToken = Str::random(80);
        Cache::put(
            $this->refreshTokenKey($refreshToken),
            [
                'user_id' => $user->id,
                'issued_at' => now()->timestamp,
            ],
            now()->addSeconds(self::REFRESH_TOKEN_SECONDS),
        );

        return [
            'access_token' => $accessToken,
            'refresh_token' => $refreshToken,
            'token_type' => 'Bearer',
            'expires_in' => 3600,
            'user' => $user->load('wallet'),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function loadLoginChallenge(string $challengeId): array
    {
        $state = Cache::get($this->loginChallengeKey($challengeId));
        if (! is_array($state)) {
            throw ValidationException::withMessages([
                'challenge_id' => ['Challenge is invalid or expired.'],
            ]);
        }

        if (((int) ($state['expires_at'] ?? 0)) < time()) {
            Cache::forget($this->loginChallengeKey($challengeId));
            throw ValidationException::withMessages([
                'challenge_id' => ['Challenge is expired.'],
            ]);
        }

        return $state;
    }

    /**
     * @param  array<string, mixed>  $state
     */
    private function saveLoginChallenge(string $challengeId, array $state): void
    {
        $ttl = max(1, ((int) ($state['expires_at'] ?? time())) - time());
        Cache::put($this->loginChallengeKey($challengeId), $state, now()->addSeconds($ttl));
    }

    private function loginChallengeKey(string $challengeId): string
    {
        return 'auth:login:challenge:'.trim($challengeId);
    }

    private function refreshTokenKey(string $token): string
    {
        return 'auth:refresh:'.trim($token);
    }

    private function quickOtpKey(string $identifier): string
    {
        return 'auth:quick-otp:'.hash('sha256', strtolower(trim($identifier)));
    }

    private function resolveUserByIdentifier(string $identifier): ?User
    {
        $value = trim($identifier);
        if ($value === '') {
            return null;
        }

        $email = strtolower($value);
        $plainPhone = ltrim($value, '+');
        $username = strtolower(ltrim($value, '@'));

        return User::query()
            ->where(function ($builder) use ($email, $plainPhone, $value, $username): void {
                $builder->where('email', $email)
                    ->orWhere('phone', $value)
                    ->orWhereRaw("REPLACE(phone, '+', '') = ?", [$plainPhone])
                    ->orWhereRaw('LOWER(username) = ?', [$username]);
            })
            ->first();
    }
}
