<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\TransactionPinPolicy;
use App\Models\TrustedDevice;
use App\Models\User;
use App\Models\UserNotificationSetting;
use App\Models\UserSecuritySetting;
use App\Services\ResendMailService;
use App\Support\DeviceSessions;
use App\Support\PasswordChanged;
use App\Support\PasswordRules;
use App\Support\TransactionPin;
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

    /** Wrong codes allowed on one sign-in before it has to start over. */
    private const LOGIN_OTP_MAX_ATTEMPTS = 5;

    private const LOGIN_OTP_MAX_RESENDS = 5;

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
        if (! PasswordRules::matches((string) $validated['password'], $user?->password) || ! $user) {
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
                'attempts' => 0,
                'resends' => 0,
                'expires_at' => now()->addSeconds(self::LOGIN_CHALLENGE_SECONDS)->timestamp,
            ],
            now()->addSeconds(self::LOGIN_CHALLENGE_SECONDS),
        );

        try {
            $this->mailService->sendOtp($email, 'login', $code, self::LOGIN_CHALLENGE_SECONDS);
        } catch (\Throwable) {
            // Saying a code was sent when it wasn't leaves someone waiting for nothing.
            Cache::forget($this->loginChallengeKey($challengeId));

            return response()->json(['message' => 'We couldn’t send your log-in code just now. Please try again in a minute.'], 503);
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

        $challengeId = (string) $validated['challenge_id'];
        $state = $this->loadLoginChallenge($challengeId);
        $candidate = hash('sha256', trim((string) $validated['code']));
        if (! hash_equals((string) ($state['otp_hash'] ?? ''), $candidate)) {
            $state['attempts'] = (int) ($state['attempts'] ?? 0) + 1;
            if ($state['attempts'] >= self::LOGIN_OTP_MAX_ATTEMPTS) {
                Cache::forget($this->loginChallengeKey($challengeId));

                throw ValidationException::withMessages([
                    'code' => ['Too many incorrect codes. Please sign in again.'],
                ]);
            }
            $this->saveLoginChallenge($challengeId, $state);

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

        $resends = (int) ($state['resends'] ?? 0);
        if ($resends >= self::LOGIN_OTP_MAX_RESENDS) {
            throw ValidationException::withMessages([
                'challenge_id' => ['Too many codes sent. Please sign in again.'],
            ]);
        }

        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        $state['otp_hash'] = hash('sha256', $code);
        $state['resends'] = $resends + 1;
        $this->saveLoginChallenge((string) $validated['challenge_id'], $state);

        try {
            $this->mailService->sendOtp($email, 'login', $code, self::LOGIN_CHALLENGE_SECONDS);
        } catch (\Throwable) {
            return response()->json(['message' => 'We couldn’t send a new code just now. Please try again in a minute.'], 503);
        }

        return response()->json([
            'challenge_id' => (string) $validated['challenge_id'],
            'email' => $email,
            'expires_in_seconds' => max(1, ((int) ($state['expires_at'] ?? time())) - time()),
            'resend_in_seconds' => 30,
            'remaining_resends' => max(0, self::LOGIN_OTP_MAX_RESENDS - (int) $state['resends']),
            'remaining_attempts' => max(0, self::LOGIN_OTP_MAX_ATTEMPTS - (int) ($state['attempts'] ?? 0)),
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

        if ($user->transaction_pin) {
            TransactionPin::verify($user, (string) $validated['pin']);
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

        // Signed out, or signed out everywhere after a password change: the refresh token died with it.
        $session = PersonalAccessToken::query()->find((int) ($state['access_token_id'] ?? 0));
        if (! $session || (int) $session->tokenable_id !== (int) $user->id) {
            throw ValidationException::withMessages([
                'refresh_token' => ['Refresh token is invalid or expired.'],
            ]);
        }
        $session->delete();

        return response()->json($this->createAuthPayload($user, $session));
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
            'new_password' => PasswordRules::rules(),
        ]);

        $user = $request->user();
        if (! Hash::check((string) $validated['current_password'], (string) $user->password)) {
            throw ValidationException::withMessages([
                'current_password' => ['Current password is incorrect.'],
            ]);
        }
        if (Hash::check((string) $validated['new_password'], (string) $user->password)) {
            throw ValidationException::withMessages([
                'new_password' => ['Choose a password you haven’t used here before.'],
            ]);
        }
        $user->update([
            'password' => (string) $validated['new_password'],
        ]);
        PasswordChanged::handle($user);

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
        if ($user->transaction_pin) {
            try {
                TransactionPin::verify($user, (string) $validated['current_pin']);
            } catch (ValidationException $e) {
                throw ValidationException::withMessages(['current_pin' => $e->errors()['pin'] ?? ['Current PIN is incorrect.']]);
            }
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
        // Off means off on every phone, not only the flag.
        if (! $enabled) {
            TrustedDevice::query()->where('user_id', $user->id)->active()->update(['revoked_at' => now()]);
        }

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
    private function createAuthPayload(User $user, ?PersonalAccessToken $replacing = null): array
    {
        $newToken = DeviceSessions::issue($user, request(), $replacing);
        $accessToken = $newToken->plainTextToken;
        $refreshToken = Str::random(80);
        Cache::put(
            $this->refreshTokenKey($refreshToken),
            [
                'user_id' => $user->id,
                'access_token_id' => $newToken->accessToken->getKey(),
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
}
