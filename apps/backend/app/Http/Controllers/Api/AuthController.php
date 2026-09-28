<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Country;
use App\Models\KycSubmission;
use App\Models\RegistrationSuccessSetting;
use App\Models\SocialAccount;
use App\Models\TransactionPinPolicy;
use App\Models\TrustedDevice;
use App\Models\User;
use App\Models\UserAppPreference;
use App\Models\UsernamePolicy;
use App\Models\UsernameReservation;
use App\Models\Wallet;
use App\Services\ResendMailService;
use App\Services\SocialIdentityVerifier;
use App\Services\UserNotificationService;
use App\Services\WalletFlowService;
use App\Services\WhatsAppGateway;
use App\Services\WhatsAppSendFailed;
use App\Support\DeviceSessions;
use App\Support\PasswordRules;
use App\Support\Sessions;
use App\Support\TransactionPin;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    private const OTP_EXPIRY_SECONDS = 300;

    private const OTP_RESEND_SECONDS = 30;

    private const OTP_MAX_ATTEMPTS = 5;

    private const REGISTER_VERIFICATION_SECONDS = 600;

    /** Signing up after Google or Apple skips the code but not the other steps; give them time. */
    private const REGISTER_SOCIAL_SECONDS = 1800;

    // An unfinished sign-up is kept this long, so people can come back to it.
    private const REGISTER_DRAFT_HOURS = 72;

    /** Personal details a sign-up draft may hold, beyond name, username, country and mobile. */
    private const DRAFT_DETAIL_FIELDS = ['date_of_birth', 'address', 'city', 'state', 'zip'];

    private const RESET_TOKEN_SECONDS = 600;

    public function __construct(
        private readonly ResendMailService $mailService,
        private readonly UserNotificationService $notifications,
        private readonly WalletFlowService $walletFlow,
    ) {}

    public function checkUsername(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'username' => $this->usernameRules(required: true),
        ]);

        $username = strtolower(trim($validated['username']));
        $available = $this->isUsernameAvailable($username);

        return response()->json([
            'username' => $username,
            'available' => $available,
        ]);
    }

    public function checkMobile(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'country_code' => ['required', 'string', 'size:2'],
            'mobile_number' => ['required', 'string', 'max:25'],
        ]);

        $country = $this->resolveCountry((string) $validated['country_code']);
        if (! $country) {
            throw ValidationException::withMessages([
                'country_code' => ['Selected country is invalid or inactive.'],
            ]);
        }

        $mobileDigits = $this->sanitizeMobileDigits((string) $validated['mobile_number']);
        if ($mobileDigits === '') {
            throw ValidationException::withMessages([
                'mobile_number' => ['Mobile number is required.'],
            ]);
        }

        $this->assertMobileLengthForCountry($country, $mobileDigits);

        $normalizedPhone = $this->normalizePhone($country->dial_code, $mobileDigits);
        $available = ! $this->phoneExists($normalizedPhone, $mobileDigits);

        return response()->json([
            'country_code' => strtoupper((string) $country->code),
            'mobile_number' => $mobileDigits,
            'phone' => $normalizedPhone,
            'available' => $available,
            'expected_digits' => $country->mobile_number_digit,
        ]);
    }

    /**
     * Sends a code to the sign-up mobile number on WhatsApp. Each number gets a few codes per
     * ten minutes and per day, and all numbers together a daily ceiling, so nobody can run up
     * sends (or get the WhatsApp number flagged) by asking over and over.
     */
    public function mobileOtpStart(Request $request, WhatsAppGateway $whatsApp): JsonResponse
    {
        $validated = $request->validate([
            'country_code' => ['required', 'string', 'size:2'],
            'mobile_number' => ['required', 'string', 'max:25'],
        ]);

        $country = $this->resolveCountry((string) $validated['country_code']);
        if (! $country) {
            throw ValidationException::withMessages(['country_code' => ['Selected country is invalid or inactive.']]);
        }
        $mobileDigits = $this->sanitizeMobileDigits((string) $validated['mobile_number']);
        $this->assertMobileLengthForCountry($country, $mobileDigits);
        $phone = $this->normalizePhone((string) $country->dial_code, $mobileDigits);
        if ($mobileDigits === '' || $this->phoneExists($phone, $mobileDigits)) {
            throw ValidationException::withMessages(['mobile_number' => ['This mobile number is already linked to a NyZen account.']]);
        }

        $numberKey = 'mobile-otp:'.sha1($phone);
        foreach ([[$numberKey.':10m', 3, 600], [$numberKey.':day', 10, 86400]] as [$key, $max, $decay]) {
            if (RateLimiter::tooManyAttempts($key, $max)) {
                $wait = (int) ceil(RateLimiter::availableIn($key) / 60);
                throw ValidationException::withMessages([
                    'mobile_number' => ["Too many codes for this number. Try again in {$wait} minute".($wait === 1 ? '' : 's').'.'],
                ]);
            }
        }

        $dayKey = 'mobile-otp:all:'.now()->format('Y-m-d');
        $sentToday = (int) Cache::get($dayKey, 0);
        if ($sentToday >= (int) config('services.whatsapp.daily_cap', 500)) {
            return response()->json(['message' => 'We can’t send codes right now. Please try again later.'], 503);
        }

        $id = (string) Str::uuid();
        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        $minutes = 10;

        try {
            $whatsApp->sendOtp($phone, $code, $minutes);
            $devCode = null;
        } catch (WhatsAppSendFailed $e) {
            // On a developer's machine with no linked number, show the code instead of failing.
            if (app()->isLocal() && config('app.debug') && in_array($e->reason, ['not_configured', 'unavailable'], true)) {
                $devCode = $code;
            } else {
                return match ($e->reason) {
                    'not_on_whatsapp' => throw ValidationException::withMessages([
                        'mobile_number' => ['This number isn’t on WhatsApp. Use the number you have WhatsApp on.'],
                    ]),
                    'busy' => response()->json(['message' => 'Lots of people are signing up right now. Try again in a few minutes.'], 503),
                    default => response()->json(['message' => 'We couldn’t send your WhatsApp code just now. Please try again in a minute.'], 503),
                };
            }
        }

        RateLimiter::hit($numberKey.':10m', 600);
        RateLimiter::hit($numberKey.':day', 86400);
        Cache::put($dayKey, $sentToday + 1, now()->addDay());
        Cache::put('mobile-otp:session:'.$id, [
            'phone' => $phone,
            'code_hash' => hash('sha256', $code),
            'attempts' => 0,
        ], now()->addMinutes($minutes));

        return response()->json(array_filter([
            'request_id' => $id,
            'sent_to' => substr($phone, 0, 4).str_repeat('•', max(0, strlen($phone) - 7)).substr($phone, -3),
            'channel' => 'whatsapp',
            'expires_in_seconds' => $minutes * 60,
            'resend_in_seconds' => 60,
            'dev_code' => $devCode,
        ], fn ($value) => $value !== null));
    }

    /** Checks the WhatsApp code; five wrong tries end it. A pass is good for signing up with that number. */
    public function mobileOtpVerify(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'request_id' => ['required', 'string', 'max:80'],
            'code' => ['required', 'digits:6'],
        ]);

        $key = 'mobile-otp:session:'.$validated['request_id'];
        $state = Cache::get($key);
        if (! is_array($state)) {
            throw ValidationException::withMessages(['code' => ['This code has expired. Send a new one.']]);
        }

        if (! hash_equals((string) $state['code_hash'], hash('sha256', (string) $validated['code']))) {
            $state['attempts'] = (int) $state['attempts'] + 1;
            if ($state['attempts'] >= 5) {
                Cache::forget($key);
                throw ValidationException::withMessages(['code' => ['Too many wrong codes. Send a new one.']]);
            }
            Cache::put($key, $state, now()->addMinutes(10));
            throw ValidationException::withMessages(['code' => ['That code isn’t right. Check the WhatsApp message and try again.']]);
        }

        Cache::forget($key);
        $token = Str::random(64);
        Cache::put('mobile-otp:verified:'.hash('sha256', $token), ['phone' => $state['phone']], now()->addMinutes(30));

        return response()->json([
            'mobile_verification_token' => $token,
            'expires_in_seconds' => 1800,
        ]);
    }

    public function usernamePolicy(): JsonResponse
    {
        $policy = $this->currentUsernamePolicy();

        return response()->json([
            'min_length' => (int) $policy->min_length,
            'max_length' => (int) $policy->max_length,
            'allowed_pattern' => '^[a-z][a-z0-9._]*$',
            'allowed_chars_hint' => 'letters, numbers, dot, underscore',
        ]);
    }

    public function pinPolicy(): JsonResponse
    {
        $policy = $this->currentPinPolicy();

        return response()->json([
            'min_length' => (int) $policy->min_length,
            'max_length' => (int) $policy->max_length,
        ]);
    }

    /**
     * Checks a new password against the password rule before sign-up goes on, so a leaked one is
     * caught on the password step rather than at the very end. Nothing is stored.
     */
    public function checkPassword(Request $request): JsonResponse
    {
        $request->validate(['password' => PasswordRules::rules()]);

        return response()->json(['ok' => true]);
    }

    public function checkEmail(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'email', 'max:190'],
        ]);

        $email = strtolower(trim($validated['email']));
        $exists = User::where('email', $email)->exists();
        // Only whether a draft exists: its details come back after the email code is verified.
        $draftExists = ! $exists && Cache::has($this->registerDraftCacheKey($email));

        return response()->json([
            'email' => $email,
            'available' => ! $exists,
            'draft_exists' => $draftExists,
            'draft' => null,
            'resume' => $draftExists ? [
                'step' => 'email_verification',
                'requires_email_reverify' => true,
                'summary' => 'You started signing up. Confirm your email to carry on.',
            ] : null,
            'recoverable_existing_account' => $exists,
        ]);
    }

    public function registerDraftStatus(Request $request): JsonResponse
    {
        return $this->checkEmail($request);
    }

    public function registerDraftReset(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'email', 'max:190'],
        ]);
        $email = strtolower(trim($validated['email']));
        Cache::forget($this->registerDraftCacheKey($email));

        return response()->json([
            'ok' => true,
            'email' => $email,
        ]);
    }

    public function updateRegisterDraft(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'registration_otp_token' => ['required', 'string', 'min:24'],
            'first_name' => ['nullable', 'string', 'max:120'],
            'last_name' => ['nullable', 'string', 'max:120'],
            'username' => $this->usernameRules(),
            'country' => ['nullable', 'string', 'max:12'],
            'mobile_number' => ['nullable', 'string', 'max:25'],
            ...$this->signupDetailRules(),
        ], $this->signupDetailMessages());

        $cacheKey = $this->registerVerificationCacheKey($validated['registration_otp_token']);
        $verification = Cache::get($cacheKey);
        if (! is_array($verification) || empty($verification['email'])) {
            throw ValidationException::withMessages([
                'registration_otp_token' => ['Registration OTP verification token is invalid or expired.'],
            ]);
        }

        $draft = is_array($verification['draft'] ?? null) ? $verification['draft'] : [];
        $username = array_key_exists('username', $validated)
            ? strtolower(trim((string) $validated['username']))
            : strtolower(trim((string) ($draft['username'] ?? '')));
        $countryCandidate = array_key_exists('country', $validated)
            ? (string) $validated['country']
            : (string) ($draft['country'] ?? '');
        $country = $this->resolveCountry($countryCandidate);
        if (array_key_exists('country', $validated) && $countryCandidate !== '' && ! $country) {
            throw ValidationException::withMessages([
                'country' => ['Selected country is invalid or inactive.'],
            ]);
        }
        $mobileDigits = array_key_exists('mobile_number', $validated)
            ? $this->sanitizeMobileDigits((string) $validated['mobile_number'])
            : $this->sanitizeMobileDigits((string) ($draft['mobile_number'] ?? ''));

        if ($username !== '') {
            if (! $this->isUsernameAvailable($username)) {
                throw ValidationException::withMessages([
                    'username' => ['This username is not available.'],
                ]);
            }
            $draft['username'] = $username;
        } elseif (array_key_exists('username', $validated)) {
            $draft['username'] = null;
        }

        if ($mobileDigits !== '' && $country) {
            $this->assertMobileLengthForCountry($country, $mobileDigits);
        }

        $expiresAt = now()->addSeconds(self::REGISTER_VERIFICATION_SECONDS);

        $updatedDraft = [
            'step' => 'security_pin',
            'first_name' => $validated['first_name'] ?? ($draft['first_name'] ?? null),
            'last_name' => $validated['last_name'] ?? ($draft['last_name'] ?? null),
            'username' => $draft['username'] ?? null,
            'country' => $country ? strtoupper((string) $country->code) : ($draft['country'] ?? null),
            'mobile_number' => $mobileDigits !== '' ? $mobileDigits : ($draft['mobile_number'] ?? null),
            'expires_at' => $expiresAt->toIso8601String(),
        ];
        foreach (self::DRAFT_DETAIL_FIELDS as $field) {
            $value = array_key_exists($field, $validated) ? trim((string) $validated[$field]) : '';
            $updatedDraft[$field] = $value !== '' ? $value : ($draft[$field] ?? null);
        }

        $verification['draft'] = $updatedDraft;
        $verification['expires_at'] = $expiresAt->timestamp;
        Cache::put($cacheKey, $verification, $expiresAt);
        Cache::put(
            $this->registerDraftCacheKey((string) $verification['email']),
            $updatedDraft,
            now()->addHours(self::REGISTER_DRAFT_HOURS),
        );

        return response()->json([
            'ok' => true,
            'draft' => $updatedDraft,
        ]);
    }

    public function registerOtpStart(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'email', 'max:190'],
            'first_name' => ['nullable', 'string', 'max:120'],
            'last_name' => ['nullable', 'string', 'max:120'],
            'country' => ['nullable', 'string', 'max:12'],
            'mobile_number' => ['nullable', 'string', 'max:25'],
            'phone' => ['nullable', 'string', 'max:25'],
            'request_id' => ['nullable', 'string', 'max:80'],
        ]);

        $email = strtolower(trim($validated['email']));
        if (User::where('email', $email)->exists()) {
            throw ValidationException::withMessages([
                'email' => ['An account already exists with this email. Please login.'],
            ]);
        }

        $draft = [
            'step' => 'email_otp_pending',
            'first_name' => $validated['first_name'] ?? null,
            'last_name' => $validated['last_name'] ?? null,
            'country' => $validated['country'] ?? null,
            'mobile_number' => $validated['mobile_number'] ?? ($validated['phone'] ?? null),
        ];

        $this->limitEmailCodes('register', $email);
        $otp = $this->createOtpSession(
            scope: 'register',
            email: $email,
            userId: null,
            existingId: $validated['request_id'] ?? null,
            draft: $draft,
        );

        try {
            $this->mailService->sendOtp($email, 'register', $otp['code'], self::OTP_EXPIRY_SECONDS);
        } catch (\Throwable $e) {
            return response()->json([
                'message' => $e->getMessage(),
            ], 503);
        }

        $response = [
            'request_id' => $otp['id'],
            'sent_to' => [
                'email' => $email,
            ],
            'expires_in_seconds' => self::OTP_EXPIRY_SECONDS,
            'resend_in_seconds' => self::OTP_RESEND_SECONDS,
            'remaining_resends' => 5,
            'remaining_attempts' => self::OTP_MAX_ATTEMPTS,
        ];

        return response()->json($response);
    }

    public function registerOtpVerify(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'request_id' => ['required', 'string', 'max:80'],
            'email' => ['required', 'email', 'max:190'],
            'email_token' => ['required', 'digits:6'],
        ]);

        $email = strtolower(trim($validated['email']));
        $otpSession = $this->verifyOtpSession('register', $validated['request_id'], $email, $validated['email_token']);

        // What was typed on an earlier visit wins over the little the code request carried.
        $draft = is_array($otpSession['draft'] ?? null) ? $otpSession['draft'] : [];
        $saved = Cache::get($this->registerDraftCacheKey($email));
        if (is_array($saved)) {
            $draft = array_merge($draft, array_filter($saved, fn ($value) => $value !== null && $value !== ''));
        }

        $verificationToken = Str::random(64);
        Cache::put(
            $this->registerVerificationCacheKey($verificationToken),
            [
                'email' => $email,
                'draft' => $draft,
                'expires_at' => now()->addSeconds(self::REGISTER_VERIFICATION_SECONDS)->timestamp,
            ],
            now()->addSeconds(self::REGISTER_VERIFICATION_SECONDS),
        );

        $response = [
            'step' => 'security_pin',
            'first_name' => $draft['first_name'] ?? null,
            'last_name' => $draft['last_name'] ?? null,
            'username' => $draft['username'] ?? null,
            'country' => $draft['country'] ?? null,
            'mobile_number' => $draft['mobile_number'] ?? null,
        ];
        foreach (self::DRAFT_DETAIL_FIELDS as $field) {
            $response[$field] = $draft[$field] ?? null;
        }

        return response()->json([
            'verification_token' => $verificationToken,
            'expires_in_seconds' => self::REGISTER_VERIFICATION_SECONDS,
            'draft' => $response,
        ]);
    }

    public function register(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'first_name' => ['nullable', 'string', 'max:80'],
            'last_name' => ['nullable', 'string', 'max:80'],
            'username' => array_merge($this->usernameRules(), ['unique:users,username']),
            'email' => ['required', 'email', 'max:190', 'unique:users,email'],
            'password' => PasswordRules::rules(required: false),
            'pin' => $this->pinRules(),
            'phone' => ['nullable', 'string', 'max:25'],
            'mobile_number' => ['nullable', 'string', 'max:25'],
            'mobile_verification_token' => ['nullable', 'string', 'max:100'],
            'country_dial_code' => ['nullable', 'string', 'max:12'],
            'country_code' => ['nullable', 'string', 'size:2'],
            'currency' => ['nullable', 'string', 'size:3'],
            'registration_otp_token' => ['required', 'string', 'min:24'],
            ...$this->signupDetailRules(),
            'accept_terms' => ['accepted'],
            'accept_privacy' => ['accepted'],
        ], [
            ...$this->signupDetailMessages(),
            'accept_terms.accepted' => 'Please accept the Terms of Service to open an account.',
            'accept_privacy.accepted' => 'Please confirm you have read the Privacy Policy.',
        ]);

        $email = strtolower(trim($validated['email']));
        $verification = Cache::get($this->registerVerificationCacheKey($validated['registration_otp_token']));

        if (! $verification || strtolower((string) ($verification['email'] ?? '')) !== $email) {
            throw ValidationException::withMessages([
                'registration_otp_token' => ['Registration OTP verification token is invalid or expired.'],
            ]);
        }

        $draft = is_array($verification['draft'] ?? null) ? $verification['draft'] : [];
        // Someone who came through Google or Apple signs in with it; everyone else needs a password.
        $social = is_array($verification['social'] ?? null) ? $verification['social'] : null;
        if ($social === null && empty($validated['password'])) {
            throw ValidationException::withMessages(['password' => ['Choose a password.']]);
        }
        $providedCountryCode = trim((string) ($validated['country_code'] ?? ''));
        $providedCountryDialCode = trim((string) ($validated['country_dial_code'] ?? ''));
        $username = isset($validated['username'])
            ? strtolower(trim($validated['username']))
            : strtolower(trim((string) ($draft['username'] ?? '')));
        $country = $this->resolveCountry(
            (string) ($validated['country_code'] ?? $validated['country_dial_code'] ?? ($draft['country'] ?? '')),
        );
        $mobileDigits = $this->sanitizeMobileDigits((string) ($validated['mobile_number'] ?? ($draft['mobile_number'] ?? '')));
        $normalizedPhone = $this->normalizePhoneFromPayload($validated, $country, $mobileDigits);

        if (($providedCountryCode !== '' || $providedCountryDialCode !== '') && ! $country) {
            throw ValidationException::withMessages([
                'country_code' => ['Selected country is invalid or inactive.'],
            ]);
        }

        if ($username !== '') {
            $policy = $this->currentUsernamePolicy();
            $min = (int) $policy->min_length;
            $max = (int) $policy->max_length;

            if (! preg_match('/^[a-z][a-z0-9._]*$/', $username) || strlen($username) < $min || strlen($username) > $max) {
                throw ValidationException::withMessages([
                    'username' => ['Username format is invalid.'],
                ]);
            }

            if (! $this->isUsernameAvailable($username)) {
                throw ValidationException::withMessages([
                    'username' => ['This username is not available.'],
                ]);
            }
        } else {
            $username = null;
        }

        if ($mobileDigits !== '') {
            if (! $country) {
                throw ValidationException::withMessages([
                    'country_code' => ['Country is required for mobile number.'],
                ]);
            }
            $this->assertMobileLengthForCountry($country, $mobileDigits);
        }

        if ($normalizedPhone !== null && $this->phoneExists($normalizedPhone, $mobileDigits)) {
            throw ValidationException::withMessages([
                'mobile_number' => ['This mobile number is already in use.'],
            ]);
        }

        // The number has to be one they received a WhatsApp code on.
        $mobileProof = null;
        if ($normalizedPhone !== null && config('services.whatsapp.require_mobile_otp')) {
            $mobileProof = 'mobile-otp:verified:'.hash('sha256', (string) ($validated['mobile_verification_token'] ?? ''));
            $verified = Cache::get($mobileProof);
            if (! is_array($verified) || ltrim((string) $verified['phone'], '+') !== ltrim($normalizedPhone, '+')) {
                throw ValidationException::withMessages([
                    'mobile_number' => ['Confirm your mobile number with the WhatsApp code first.'],
                ]);
            }
        }

        $draftFirstName = trim((string) ($draft['first_name'] ?? ''));
        $draftLastName = trim((string) ($draft['last_name'] ?? ''));
        $firstName = trim((string) ($validated['first_name'] ?? $draftFirstName));
        $lastName = trim((string) ($validated['last_name'] ?? $draftLastName));
        $displayName = trim((string) ($validated['name'] ?? ''));

        if ($firstName !== '' || $lastName !== '') {
            $displayName = trim($firstName.' '.$lastName);
        }

        if ($displayName === '') {
            $displayName = 'NyZen User';
        }

        $details = [];
        foreach (self::DRAFT_DETAIL_FIELDS as $field) {
            $value = trim((string) ($validated[$field] ?? ($draft[$field] ?? '')));
            $details[$field] = $value !== '' ? $value : null;
        }
        $agreedAt = now();

        $user = User::create([
            'name' => $displayName,
            'firstname' => $firstName !== '' ? $firstName : null,
            'lastname' => $lastName !== '' ? $lastName : null,
            'username' => $username,
            'email' => $email,
            // Without one chosen, a password nobody knows; "Forgot password" can set a real one.
            'password' => $validated['password'] ?? Str::random(48),
            'transaction_pin' => $validated['pin'] ?? null,
            'phone' => $normalizedPhone,
            'country_code' => $country ? strtoupper((string) $country->code) : null,
            ...$details,
            'terms_accepted_at' => $agreedAt,
            'terms_version' => (string) config('legal.terms_version'),
            'privacy_accepted_at' => $agreedAt,
            'privacy_version' => (string) config('legal.privacy_version'),
            'role' => 'user',
            'account_status' => 'active',
        ]);
        // One sign-up per WhatsApp code.
        if ($mobileProof !== null) {
            Cache::forget($mobileProof);
        }

        $wallet = Wallet::create([
            'user_id' => $user->id,
            'currency' => $this->walletFlow->resolveCurrency(
                $user,
                isset($validated['currency']) ? (string) $validated['currency'] : null,
            ),
            'balance' => 0,
            'status' => 'active',
        ]);

        UserAppPreference::query()->updateOrCreate(
            ['user_id' => $user->id],
            [
                'currency' => (string) $wallet->currency,
                'theme' => 'system',
                'language' => 'en',
                'balance_hidden' => false,
                'haptics_enabled' => true,
            ],
        );

        if ($social !== null) {
            SocialAccount::query()->create([
                'user_id' => $user->id,
                'provider' => (string) $social['provider'],
                'provider_user_id' => (string) $social['subject'],
                'email' => $email,
                'last_used_at' => now(),
            ]);
        }

        Cache::forget($this->registerVerificationCacheKey($validated['registration_otp_token']));
        Cache::forget($this->registerDraftCacheKey($email));

        $session = DeviceSessions::issueWithRefresh($user, request());
        $token = $session['access_token'];

        try {
            $this->mailService->sendWelcome($email, $user->name);
        } catch (\Throwable) {
            // Keep signup flow resilient if email provider is temporarily unavailable.
        }

        $this->notifications->notify(
            $user,
            'Welcome to NyZen',
            'Your account is ready. Complete your profile and start using your wallet.',
            [
                'category' => 'system',
                'type' => 'welcome',
            ],
            [
                'category' => 'system',
                'type' => 'welcome',
                'send_email' => false,
            ],
        );

        $successSetting = RegistrationSuccessSetting::current();
        $nextSteps = $successSetting->nextStepsArray();

        return response()->json([
            'message' => 'Registration successful',
            'token' => $token,
            'access_token' => $token,
            'refresh_token' => $session['refresh_token'],
            'token_type' => 'Bearer',
            'expires_in' => $session['expires_in'],
            'user' => $this->serializeAuthUser($user->fresh()),
            'wallet' => $wallet,
            'registration_success' => [
                'title' => (string) $successSetting->title,
                'subtitle' => (string) $successSetting->subtitle,
                'kyc_required' => (bool) $successSetting->kyc_required,
                'next_steps' => $nextSteps,
                'account' => [
                    'email' => $user->email,
                    'username' => $user->username,
                    'country_code' => $user->country_code,
                    'wallet_currency' => $wallet->currency,
                    'created_at' => optional($user->created_at)?->toIso8601String(),
                ],
            ],
        ], 201);
    }

    /**
     * Signing in, or starting to sign up, with Google or Apple. A known account is signed in. An
     * email that already has an account is linked to it, since the provider has confirmed the
     * email. Anyone new gets the same proof a verified email code would give, and carries on
     * signing up without a code or a password.
     */
    public function socialSignIn(Request $request, SocialIdentityVerifier $verifier): JsonResponse
    {
        $validated = $request->validate([
            'provider' => ['required', 'string', 'in:google,apple'],
            'id_token' => ['required', 'string', 'max:8192'],
            // Apple gives the name to the app, once, and never puts it in the token.
            'first_name' => ['nullable', 'string', 'max:80'],
            'last_name' => ['nullable', 'string', 'max:80'],
        ]);

        $identity = $verifier->verify((string) $validated['provider'], (string) $validated['id_token']);

        $linked = SocialAccount::query()
            ->where('provider', $identity['provider'])
            ->where('provider_user_id', $identity['subject'])
            ->first();
        $user = $linked instanceof SocialAccount
            ? $linked->user
            : User::query()->where('email', $identity['email'])->first();

        if ($user instanceof User) {
            if ($user->account_status !== 'active') {
                return response()->json(['message' => 'Your account is not active.'], 403);
            }

            SocialAccount::query()->updateOrCreate(
                ['user_id' => $user->id, 'provider' => $identity['provider']],
                ['provider_user_id' => $identity['subject'], 'email' => $identity['email'], 'last_used_at' => now()],
            );
            $user->update(['last_login_at' => now()]);
            $this->notifications->notify(
                $user,
                'New login detected',
                'Your account was accessed with '.ucfirst($identity['provider']).'.',
                ['category' => 'system', 'type' => 'login'],
                ['category' => 'security', 'type' => 'login'],
            );
            // Google or Apple vouches for the email; the PIN still proves it's them, as with a password.
            $challengeId = (string) Str::uuid();
            Cache::put('auth:login:challenge:'.$challengeId, [
                'user_id' => $user->id,
                'email' => $user->email,
                'otp_hash' => '',
                'email_verified' => true,
                'attempts' => 0,
                'resends' => 0,
                'expires_at' => now()->addMinutes(10)->timestamp,
            ], now()->addMinutes(10));

            return response()->json([
                'status' => 'pin_required',
                'challenge_id' => $challengeId,
                'email' => $user->email,
                'expires_in_seconds' => 600,
            ]);
        }

        $firstName = trim((string) ($validated['first_name'] ?? $identity['first_name'] ?? ''));
        $lastName = trim((string) ($validated['last_name'] ?? $identity['last_name'] ?? ''));
        $verificationToken = Str::random(64);
        Cache::put(
            $this->registerVerificationCacheKey($verificationToken),
            [
                'email' => $identity['email'],
                'draft' => array_filter(['first_name' => $firstName, 'last_name' => $lastName]),
                'social' => ['provider' => $identity['provider'], 'subject' => $identity['subject']],
                'expires_at' => now()->addSeconds(self::REGISTER_SOCIAL_SECONDS)->timestamp,
            ],
            now()->addSeconds(self::REGISTER_SOCIAL_SECONDS),
        );

        return response()->json([
            'status' => 'new_account',
            'registration_otp_token' => $verificationToken,
            'expires_in_seconds' => self::REGISTER_SOCIAL_SECONDS,
            'email' => $identity['email'],
            'first_name' => $firstName !== '' ? $firstName : null,
            'last_name' => $lastName !== '' ? $lastName : null,
        ]);
    }

    /**
     * Logging in with a fingerprint: the phone unlocked the secret it keeps behind the fingerprint
     * and sends it with its id. Five wrong secrets for one phone and that phone is removed.
     */
    public function biometricLogin(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'device_id' => ['required', 'uuid'],
            'secret' => ['required', 'string', 'size:64'],
        ]);

        $device = TrustedDevice::query()->where('device_id', $validated['device_id'])->active()->first();
        $failures = 'trusted-device-failures:'.$validated['device_id'];

        if (! $device instanceof TrustedDevice || ! hash_equals($device->secret_hash, hash('sha256', (string) $validated['secret']))) {
            if ($device instanceof TrustedDevice && Cache::increment($failures) >= 5) {
                $device->forceFill(['revoked_at' => now()])->save();
                Cache::forget($failures);
            }

            throw ValidationException::withMessages([
                'device' => ['Fingerprint login isn’t set up on this phone any more. Log in with your password.'],
            ]);
        }

        $user = $device->user;
        if (! $user instanceof User || $user->account_status !== 'active') {
            return response()->json(['message' => 'Your account is not active.'], 403);
        }

        Cache::forget($failures);
        $device->forceFill(['last_used_at' => now()])->save();
        $user->update(['last_login_at' => now()]);
        $session = DeviceSessions::issueWithRefresh($user, request());
        $token = $session['access_token'];

        return response()->json([
            'message' => 'Login successful',
            'token' => $token,
            'access_token' => $token,
            'refresh_token' => $session['refresh_token'],
            'token_type' => 'Bearer',
            'expires_in' => $session['expires_in'],
            'user' => $this->serializeAuthUser($user->fresh()),
        ]);
    }

    public function passwordResetStart(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'email', 'max:190'],
            'reset_id' => ['nullable', 'string', 'max:80'],
        ]);

        $email = strtolower(trim($validated['email']));
        $user = User::where('email', $email)->first();

        $this->limitEmailCodes('password_reset', $email);
        $otp = $this->createOtpSession(
            scope: 'password_reset',
            email: $email,
            userId: $user?->id,
            existingId: $validated['reset_id'] ?? null,
        );

        if ($user) {
            try {
                $this->mailService->sendOtp($email, 'password_reset', $otp['code'], self::OTP_EXPIRY_SECONDS);
            } catch (\Throwable) {
                return response()->json([
                    'message' => 'We couldn’t send your code just now. Please try again in a minute.',
                ], 503);
            }
        }

        $response = [
            'reset_id' => $otp['id'],
            'sent_to' => ['email' => $email],
            'expires_in_seconds' => self::OTP_EXPIRY_SECONDS,
            'resend_in_seconds' => self::OTP_RESEND_SECONDS,
            'remaining_resends' => 5,
            'remaining_attempts' => self::OTP_MAX_ATTEMPTS,
        ];

        return response()->json($response);
    }

    public function passwordResetVerify(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'reset_id' => ['required', 'string', 'max:80'],
            'email' => ['required', 'email', 'max:190'],
            'code' => ['required', 'digits:6'],
        ]);

        $email = strtolower(trim($validated['email']));
        $otpSession = $this->verifyOtpSession('password_reset', $validated['reset_id'], $email, $validated['code']);

        if (empty($otpSession['user_id'])) {
            throw ValidationException::withMessages([
                'email' => ['Account not found.'],
            ]);
        }

        $resetToken = Str::random(64);
        Cache::put(
            $this->resetTokenCacheKey('password', $resetToken),
            [
                'user_id' => $otpSession['user_id'],
                'email' => $email,
                'expires_at' => now()->addSeconds(self::RESET_TOKEN_SECONDS)->timestamp,
            ],
            now()->addSeconds(self::RESET_TOKEN_SECONDS),
        );

        return response()->json([
            'reset_token' => $resetToken,
            'expires_in_seconds' => self::RESET_TOKEN_SECONDS,
        ]);
    }

    public function passwordResetConfirm(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'reset_token' => ['required', 'string', 'min:24'],
            'password' => PasswordRules::rules(),
        ]);

        $tokenKey = $this->resetTokenCacheKey('password', $validated['reset_token']);
        $tokenState = Cache::get($tokenKey);

        if (! $tokenState || empty($tokenState['user_id'])) {
            throw ValidationException::withMessages([
                'reset_token' => ['Reset token is invalid or expired.'],
            ]);
        }

        $user = User::find($tokenState['user_id']);
        if (! $user) {
            throw ValidationException::withMessages([
                'reset_token' => ['Account not found.'],
            ]);
        }

        // Taken once: a second request with the same token finds nothing.
        Cache::forget($tokenKey);

        $user->update([
            'password' => $validated['password'],
        ]);

        // A reset usually means someone else may have the password: end every session.
        Sessions::revokeAll($user);

        try {
            $this->mailService->sendSecurityNotice(
                $user->email,
                'NyZen Password Updated',
                'Your NyZen account password was updated successfully.',
            );
        } catch (\Throwable) {
            // Keep reset flow resilient if email provider is temporarily unavailable.
        }

        $this->notifications->notify(
            $user,
            'Password updated',
            'Your NyZen account password was updated successfully.',
            [
                'category' => 'security',
                'type' => 'password_updated',
            ],
            [
                'category' => 'security',
                'type' => 'password_updated',
                'send_email' => false,
            ],
        );

        return response()->json([
            'ok' => true,
        ]);
    }

    public function pinResetStart(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'email', 'max:190'],
            'password' => ['required', 'string'],
            'reset_id' => ['nullable', 'string', 'max:80'],
        ]);

        $email = strtolower(trim($validated['email']));
        $user = User::where('email', $email)->first();
        if (! PasswordRules::matches((string) $validated['password'], $user?->password) || ! $user) {
            throw ValidationException::withMessages([
                'password' => ['That email and password don’t match an account.'],
            ]);
        }

        $this->limitEmailCodes('pin_reset', $email);
        $otp = $this->createOtpSession(
            scope: 'pin_reset',
            email: $email,
            userId: $user->id,
            existingId: $validated['reset_id'] ?? null,
        );

        try {
            $this->mailService->sendOtp($email, 'pin_reset', $otp['code'], self::OTP_EXPIRY_SECONDS);
        } catch (\Throwable) {
            return response()->json([
                'message' => 'We couldn’t send your code just now. Please try again in a minute.',
            ], 503);
        }

        $response = [
            'reset_id' => $otp['id'],
            'sent_to' => ['email' => $email],
            'expires_in_seconds' => self::OTP_EXPIRY_SECONDS,
            'resend_in_seconds' => self::OTP_RESEND_SECONDS,
            'remaining_resends' => 5,
            'remaining_attempts' => self::OTP_MAX_ATTEMPTS,
        ];

        return response()->json($response);
    }

    public function pinResetVerify(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'reset_id' => ['required', 'string', 'max:80'],
            'email' => ['required', 'email', 'max:190'],
            'code' => ['required', 'digits:6'],
        ]);

        $email = strtolower(trim($validated['email']));
        $otpSession = $this->verifyOtpSession('pin_reset', $validated['reset_id'], $email, $validated['code']);

        if (empty($otpSession['user_id'])) {
            throw ValidationException::withMessages([
                'email' => ['Account not found.'],
            ]);
        }

        $resetToken = Str::random(64);
        Cache::put(
            $this->resetTokenCacheKey('pin', $resetToken),
            [
                'user_id' => $otpSession['user_id'],
                'email' => $email,
                'expires_at' => now()->addSeconds(self::RESET_TOKEN_SECONDS)->timestamp,
            ],
            now()->addSeconds(self::RESET_TOKEN_SECONDS),
        );

        return response()->json([
            'reset_token' => $resetToken,
            'expires_in_seconds' => self::RESET_TOKEN_SECONDS,
        ]);
    }

    public function pinResetConfirm(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'reset_token' => ['required', 'string', 'min:24'],
            'pin' => $this->pinRules(required: true),
        ]);

        $tokenKey = $this->resetTokenCacheKey('pin', $validated['reset_token']);
        $tokenState = Cache::get($tokenKey);

        if (! $tokenState || empty($tokenState['user_id'])) {
            throw ValidationException::withMessages([
                'reset_token' => ['Reset token is invalid or expired.'],
            ]);
        }

        $user = User::find($tokenState['user_id']);
        if (! $user) {
            throw ValidationException::withMessages([
                'reset_token' => ['Account not found.'],
            ]);
        }

        Cache::forget($tokenKey);

        $user->update([
            'transaction_pin' => $validated['pin'],
        ]);

        TransactionPin::clearLock($user);
        Sessions::revokeAll($user);

        try {
            $this->mailService->sendSecurityNotice(
                $user->email,
                'NyZen Transaction PIN Updated',
                'Your NyZen transaction PIN was updated successfully.',
            );
        } catch (\Throwable) {
            // Keep reset flow resilient if email provider is temporarily unavailable.
        }

        $this->notifications->notify(
            $user,
            'Transaction PIN updated',
            'Your NyZen transaction PIN was updated successfully.',
            [
                'category' => 'security',
                'type' => 'pin_updated',
            ],
            [
                'category' => 'security',
                'type' => 'pin_updated',
                'send_email' => false,
            ],
        );

        return response()->json([
            'ok' => true,
        ]);
    }

    public function me(Request $request): JsonResponse
    {
        return response()->json([
            'user' => $this->serializeAuthUser($request->user()->fresh()),
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeAuthUser(User $user): array
    {
        $walletSummary = $this->walletFlow->summarizeWallets($user);
        $activeCurrency = $walletSummary['active_currency'];
        $wallet = $walletSummary['wallet'];
        $latestKycStatus = $this->resolveEffectiveKycStatus((int) $user->id);
        $kv = $this->resolveKycFlag(is_string($latestKycStatus) ? $latestKycStatus : null);
        $sv = trim((string) $user->phone) !== '' ? 1 : 0;
        $ev = trim((string) $user->email) !== '' ? 1 : 0;
        $profileCompleteness = [
            'next_step' => $kv === 1 ? 'ready' : 'complete_kyc',
            'missing' => $kv === 1 ? [] : ['kyc'],
        ];

        return array_merge($user->toArray(), [
            'balance' => (float) ($wallet['available_balance'] ?? 0),
            'active_currency' => $activeCurrency,
            'kv' => $kv,
            'sv' => $sv,
            'ev' => $ev,
            'profile_completeness' => $profileCompleteness,
            'wallet' => [
                'id' => $wallet['id'] ?? null,
                'balance' => (float) ($wallet['available_balance'] ?? 0),
                'currency' => (string) ($wallet['currency'] ?? $activeCurrency),
                'status' => (string) ($wallet['status'] ?? 'active'),
            ],
            'wallets' => $walletSummary['wallets'],
            'supported_currencies' => $walletSummary['supported_currencies'],
        ]);
    }

    private function resolveKycFlag(?string $status): int
    {
        $value = strtolower(trim((string) $status));

        return match ($value) {
            'approved', 'verified', 'success' => 1,
            'pending', 'submitted', 'processing', 'in_review', 'session_created', 'escalated' => 2,
            'rejected', 'declined', 'failed', 'expired' => 3,
            default => 0,
        };
    }

    private function resolveEffectiveKycStatus(int $userId): ?string
    {
        return KycSubmission::effectiveStatusForUser($userId);
    }

    public function logout(Request $request): JsonResponse
    {
        $token = $request->user()?->currentAccessToken();

        if ($token) {
            $token->delete();
        }

        $refreshToken = trim((string) $request->input('refresh_token', ''));
        if ($refreshToken !== '') {
            Cache::forget('auth:refresh:'.$refreshToken);
        }

        return response()->json([
            'message' => 'Logged out successfully',
        ]);
    }

    /**
     * Every code sent by email counts: at least 30 seconds apart and five an hour for one address
     * and purpose, so nobody can flood someone's inbox or run through the email allowance.
     */
    private function limitEmailCodes(string $scope, string $email): void
    {
        $key = 'email-code:'.$scope.':'.sha1(strtolower($email));
        foreach ([[$key.':gap', 1, 30], [$key.':hour', 5, 3600]] as [$limitKey, $max, $decay]) {
            if (RateLimiter::tooManyAttempts($limitKey, $max)) {
                $wait = RateLimiter::availableIn($limitKey);
                throw ValidationException::withMessages([
                    'email' => [$wait <= 60
                        ? "Wait {$wait} seconds before asking for another code."
                        : 'Too many codes for this email. Try again in '.(int) ceil($wait / 60).' minutes.'],
                ]);
            }
        }
        RateLimiter::hit($key.':gap', 30);
        RateLimiter::hit($key.':hour', 3600);
    }

    private function createOtpSession(
        string $scope,
        string $email,
        ?int $userId,
        ?string $existingId = null,
        ?array $draft = null,
    ): array {
        $id = (string) Str::uuid();
        if (is_string($existingId) && trim($existingId) !== '') {
            $previous = Cache::get($this->otpCacheKey($scope, trim($existingId)));
            if (is_array($previous) && strtolower((string) ($previous['email'] ?? '')) === strtolower($email)) {
                $id = trim($existingId);
            }
        }
        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        $expiresAt = now()->addSeconds(self::OTP_EXPIRY_SECONDS)->timestamp;

        Cache::put(
            $this->otpCacheKey($scope, $id),
            [
                'email' => $email,
                'user_id' => $userId,
                'code_hash' => hash('sha256', $code),
                'attempts' => 0,
                'max_attempts' => self::OTP_MAX_ATTEMPTS,
                'expires_at' => $expiresAt,
                'draft' => $draft,
            ],
            now()->addSeconds(self::OTP_EXPIRY_SECONDS),
        );

        return [
            'id' => $id,
            'code' => $code,
        ];
    }

    private function verifyOtpSession(string $scope, string $id, string $email, string $code): array
    {
        $cacheKey = $this->otpCacheKey($scope, $id);
        $state = Cache::get($cacheKey);

        if (! $state || ! is_array($state)) {
            throw ValidationException::withMessages([
                'code' => ['OTP is invalid or expired.'],
            ]);
        }

        if (strtolower((string) ($state['email'] ?? '')) !== strtolower($email)) {
            throw ValidationException::withMessages([
                'email' => ['Email does not match this OTP session.'],
            ]);
        }

        $attempts = (int) ($state['attempts'] ?? 0);
        $maxAttempts = (int) ($state['max_attempts'] ?? self::OTP_MAX_ATTEMPTS);
        if ($attempts >= $maxAttempts) {
            Cache::forget($cacheKey);
            throw ValidationException::withMessages([
                'code' => ['Too many invalid attempts. Please request a new OTP.'],
            ]);
        }

        $candidateHash = hash('sha256', trim($code));
        if (! hash_equals((string) ($state['code_hash'] ?? ''), $candidateHash)) {
            $state['attempts'] = $attempts + 1;
            $ttl = max(1, ((int) ($state['expires_at'] ?? time())) - time());
            Cache::put($cacheKey, $state, now()->addSeconds($ttl));

            throw ValidationException::withMessages([
                'code' => ['The OTP code is incorrect.'],
            ]);
        }

        Cache::forget($cacheKey);

        return $state;
    }

    private function otpCacheKey(string $scope, string $id): string
    {
        return "auth:otp:{$scope}:{$id}";
    }

    private function registerVerificationCacheKey(string $token): string
    {
        return "auth:register:verification:{$token}";
    }

    private function registerDraftCacheKey(string $email): string
    {
        return 'auth:register:draft:'.hash('sha256', strtolower(trim($email)));
    }

    /**
     * Date of birth and home address, as sign-up collects them.
     *
     * @return array<string, array<int, string>>
     */
    private function signupDetailRules(): array
    {
        $minimumAge = max(0, (int) config('legal.minimum_age', 18));

        return [
            'date_of_birth' => [
                'nullable',
                'date_format:Y-m-d',
                'after_or_equal:1900-01-01',
                'before_or_equal:'.now()->subYears($minimumAge)->toDateString(),
            ],
            'address' => ['nullable', 'string', 'max:255'],
            'city' => ['nullable', 'string', 'max:80'],
            'state' => ['nullable', 'string', 'max:80'],
            'zip' => ['nullable', 'string', 'max:20'],
        ];
    }

    /**
     * @return array<string, string>
     */
    private function signupDetailMessages(): array
    {
        $minimumAge = max(0, (int) config('legal.minimum_age', 18));

        return [
            'date_of_birth.before_or_equal' => "You need to be at least {$minimumAge} to open a NyZen account.",
            'date_of_birth.after_or_equal' => 'Please check your date of birth.',
            'date_of_birth.date_format' => 'Please enter your date of birth as YYYY-MM-DD.',
        ];
    }

    private function resetTokenCacheKey(string $scope, string $token): string
    {
        return "auth:reset:{$scope}:{$token}";
    }

    private function isUsernameAvailable(string $username): bool
    {
        $normalized = strtolower(trim($username));
        if ($normalized === '') {
            return false;
        }

        $userExists = User::whereRaw('LOWER(username) = ?', [$normalized])->exists();
        if ($userExists) {
            return false;
        }

        $reserved = UsernameReservation::query()
            ->where('is_active', true)
            ->whereRaw('LOWER(username) = ?', [$normalized])
            ->exists();

        return ! $reserved;
    }

    private function usernameRules(bool $required = false): array
    {
        $policy = $this->currentUsernamePolicy();

        return [
            $required ? 'required' : 'nullable',
            'string',
            'min:'.(int) $policy->min_length,
            'max:'.(int) $policy->max_length,
            'regex:/^[a-z][a-z0-9._]*$/',
        ];
    }

    private function pinRules(bool $required = false): array
    {
        $policy = $this->currentPinPolicy();
        $min = (int) $policy->min_length;
        $max = (int) $policy->max_length;
        $regex = sprintf('/^\\d{%d,%d}$/', $min, $max);

        return [
            $required ? 'required' : 'nullable',
            'string',
            'regex:'.$regex,
        ];
    }

    private function currentUsernamePolicy(): UsernamePolicy
    {
        return UsernamePolicy::current();
    }

    private function currentPinPolicy(): TransactionPinPolicy
    {
        return TransactionPinPolicy::current();
    }

    private function resolveCountry(?string $value): ?Country
    {
        $candidate = trim((string) $value);
        if ($candidate === '') {
            return null;
        }

        $upper = strtoupper($candidate);
        if (strlen($upper) === 2) {
            return Country::query()
                ->where('is_active', true)
                ->whereRaw('UPPER(code) = ?', [$upper])
                ->first();
        }

        return Country::query()
            ->where('is_active', true)
            ->where('dial_code', $candidate)
            ->first();
    }

    private function sanitizeMobileDigits(string $mobile): string
    {
        return preg_replace('/\D+/', '', $mobile) ?? '';
    }

    private function assertMobileLengthForCountry(Country $country, string $mobileDigits): void
    {
        $expected = (int) ($country->mobile_number_digit ?? 0);
        if ($expected > 0 && strlen($mobileDigits) !== $expected) {
            throw ValidationException::withMessages([
                'mobile_number' => ["Mobile number must be exactly {$expected} digits for {$country->name}."],
            ]);
        }
    }

    private function normalizePhone(string $dialCode, string $mobileDigits): string
    {
        $cleanDial = trim($dialCode);
        if ($cleanDial === '') {
            return $mobileDigits;
        }

        if ($cleanDial[0] !== '+') {
            $cleanDial = '+'.ltrim($cleanDial, '+');
        }

        return $cleanDial.$mobileDigits;
    }

    private function normalizePhoneFromPayload(array $validated, ?Country $country, string $mobileDigits): ?string
    {
        $rawPhone = trim((string) ($validated['phone'] ?? ''));
        if ($rawPhone !== '') {
            return $rawPhone;
        }

        if ($mobileDigits === '') {
            return null;
        }

        $dial = trim((string) ($validated['country_dial_code'] ?? ''));
        if ($dial === '' && $country) {
            $dial = (string) $country->dial_code;
        }

        if ($dial === '') {
            return $mobileDigits;
        }

        return $this->normalizePhone($dial, $mobileDigits);
    }

    private function phoneExists(string $normalizedPhone, string $mobileDigits = ''): bool
    {
        $plain = ltrim($normalizedPhone, '+');
        $query = User::query()
            ->where('phone', $normalizedPhone)
            ->orWhereRaw("REPLACE(phone, '+', '') = ?", [$plain]);

        if ($mobileDigits !== '') {
            $query->orWhere('phone', $mobileDigits);
        }

        return $query->exists();
    }
}
