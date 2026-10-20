<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Country;
use App\Models\KycSubmission;
use App\Models\StatementIssue;
use App\Models\TrustedDevice;
use App\Models\User;
use App\Models\UserAppPreference;
use App\Models\UserDeviceToken;
use App\Models\UsernamePolicy;
use App\Models\UsernameReservation;
use App\Models\UserNotification;
use App\Models\UserNotificationSetting;
use App\Models\UserPrivacyPreference;
use App\Services\StatementService;
use App\Services\UserNotificationService;
use App\Services\WalletFlowService;
use App\Support\AccountClosure;
use App\Support\AvatarImage;
use App\Support\DeviceSessions;
use App\Support\MediaStorage;
use App\Support\PasswordChanged;
use App\Support\PasswordRules;
use App\Support\TransactionPin;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\PersonalAccessToken;

class UserProfileController extends Controller
{
    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly UserNotificationService $notifications,
        private readonly StatementService $statementService,
    ) {}

    public function userInfo(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user()->fresh();

        return response()->json([
            'user' => $this->serializeUserProfile($user),
        ]);
    }

    public function profileSetting(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['nullable', 'string', 'max:120'],
            'firstname' => ['nullable', 'string', 'max:80'],
            'lastname' => ['nullable', 'string', 'max:80'],
            'username' => ['nullable', 'string', 'min:3', 'max:40', 'regex:/^[a-z][a-z0-9._]*$/'],
            'mobile' => ['nullable', 'string', 'max:25'],
            'country_code' => ['nullable', 'string', 'size:2'],
            'address' => ['nullable', 'string', 'max:255'],
            'city' => ['nullable', 'string', 'max:80'],
            'state' => ['nullable', 'string', 'max:80'],
            'zip' => ['nullable', 'string', 'max:20'],
            'gender' => ['nullable', 'string', 'max:20'],
            'image' => ['nullable', 'string', 'max:255'],
            'remove_avatar' => ['nullable', 'boolean'],
        ]);

        /** @var User $user */
        $user = $request->user();
        $updates = [];

        if (array_key_exists('username', $validated)) {
            $username = strtolower(trim((string) $validated['username']));
            if ($username !== '') {
                // The same rules as signing up: the policy's length, and no reserved names.
                $policy = UsernamePolicy::current();
                if (strlen($username) < (int) $policy->min_length || strlen($username) > (int) $policy->max_length) {
                    throw ValidationException::withMessages([
                        'username' => ["Usernames are {$policy->min_length} to {$policy->max_length} characters."],
                    ]);
                }
                $exists = User::query()
                    ->whereRaw('LOWER(username) = ?', [$username])
                    ->where('id', '!=', $user->id)
                    ->exists()
                    || UsernameReservation::query()
                        ->where('is_active', true)
                        ->whereRaw('LOWER(username) = ?', [$username])
                        ->exists();
                if ($exists) {
                    throw ValidationException::withMessages([
                        'username' => ['This username is already in use.'],
                    ]);
                }
            }
            $updates['username'] = $username !== '' ? $username : null;
        }

        if (array_key_exists('mobile', $validated)) {
            $mobile = trim((string) $validated['mobile']);
            if ($mobile !== '') {
                $exists = User::query()
                    ->where('id', '!=', $user->id)
                    ->where(function ($builder) use ($mobile): void {
                        $builder->where('phone', $mobile)
                            ->orWhereRaw("REPLACE(phone, '+', '') = ?", [ltrim($mobile, '+')]);
                    })
                    ->exists();
                if ($exists) {
                    throw ValidationException::withMessages([
                        'mobile' => ['This mobile number is already in use.'],
                    ]);
                }
                $updates['phone'] = $mobile;
            } else {
                $updates['phone'] = null;
            }
        }

        if (array_key_exists('country_code', $validated)) {
            $countryCode = strtoupper(trim((string) $validated['country_code']));
            if ($countryCode !== '') {
                $country = Country::query()
                    ->whereRaw('UPPER(code) = ?', [$countryCode])
                    ->first();
                if (! $country) {
                    throw ValidationException::withMessages([
                        'country_code' => ['Selected country is invalid.'],
                    ]);
                }
                $updates['country_code'] = $countryCode;
            } else {
                $updates['country_code'] = null;
            }
        }

        foreach (['firstname', 'lastname', 'address', 'city', 'state', 'zip', 'gender'] as $field) {
            if (! array_key_exists($field, $validated)) {
                continue;
            }
            $value = trim((string) $validated[$field]);
            $updates[$field] = $value !== '' ? $value : null;
        }

        if (
            array_key_exists('name', $validated)
            || array_key_exists('firstname', $validated)
            || array_key_exists('lastname', $validated)
        ) {
            $name = trim((string) ($validated['name'] ?? ''));
            $first = (string) ($updates['firstname'] ?? $user->firstname ?? '');
            $last = (string) ($updates['lastname'] ?? $user->lastname ?? '');
            if ($name === '') {
                $name = trim(implode(' ', array_filter([$first, $last])));
            }
            if ($name !== '') {
                $updates['name'] = $name;
            }
        }

        if (! empty($validated['remove_avatar'])) {
            $oldPath = trim((string) ($user->profile_photo_path ?? ''));
            MediaStorage::deleteMedia($oldPath);
            $updates['profile_photo_path'] = null;
        }

        if ($updates !== []) {
            $user->fill($updates)->save();
        }

        return response()->json([
            'user' => $this->serializeUserProfile($user->fresh()),
        ]);
    }

    public function userDataSubmit(Request $request): JsonResponse
    {
        return $this->profileSetting($request);
    }

    public function uploadAvatar(Request $request): JsonResponse
    {
        // JPG or PNG up to 5 MB, judged by what the file holds rather than its name, and big enough
        // to fill the 512px square without looking soft.
        $validated = $request->validate([
            'avatar' => [
                'required', 'file', 'mimes:jpg,jpeg,png', 'mimetypes:image/jpeg,image/png', 'max:'.AvatarImage::MAX_KB,
                'dimensions:min_width='.AvatarImage::MIN_SIDE.',min_height='.AvatarImage::MIN_SIDE,
            ],
            // The square the user framed in the app, as fractions of the photo.
            'crop_x' => ['nullable', 'numeric', 'between:0,1', 'required_with:crop_y,crop_size'],
            'crop_y' => ['nullable', 'numeric', 'between:0,1', 'required_with:crop_x,crop_size'],
            'crop_size' => ['nullable', 'numeric', 'between:0.05,1', 'required_with:crop_x,crop_y'],
        ], [
            'avatar.required' => 'Choose a photo to upload.',
            'avatar.mimes' => 'Use a JPG or PNG photo.',
            'avatar.mimetypes' => 'Use a JPG or PNG photo.',
            'avatar.max' => 'That photo is over 5 MB. Choose a smaller one.',
            'avatar.dimensions' => 'That photo is too small. Use one at least '.AvatarImage::MIN_SIDE.' pixels across.',
        ]);

        /** @var User $user */
        $user = $request->user();
        $oldPath = trim((string) ($user->profile_photo_path ?? ''));

        $avatarFile = $validated['avatar'];
        if (! AvatarImage::isJpegOrPng((string) $avatarFile->getRealPath())) {
            throw ValidationException::withMessages(['avatar' => ['Use a JPG or PNG photo.']]);
        }
        // A photo of a vast number of pixels is a few MB on disk but gigabytes once opened.
        if (! AvatarImage::fitsInMemory((string) $avatarFile->getRealPath())) {
            throw ValidationException::withMessages(['avatar' => ['That photo is too large to use. Try a smaller one.']]);
        }
        $crop = isset($validated['crop_size'])
            ? ['x' => (float) $validated['crop_x'], 'y' => (float) $validated['crop_y'], 'size' => (float) $validated['crop_size']]
            : null;
        $square = AvatarImage::square((string) $avatarFile->getRealPath(), $crop);
        if ($square === null) {
            throw ValidationException::withMessages(['avatar' => ['That photo couldn’t be opened. Try another one.']]);
        }
        $path = 'avatars/'.Str::uuid().'.jpg';
        MediaStorage::media()->put($path, $square, ['visibility' => 'public', 'ContentType' => 'image/jpeg', 'CacheControl' => 'public, max-age=31536000, immutable']);
        // Only once the new photo is safely stored does the old one go.
        MediaStorage::deleteMedia($oldPath);

        $user->forceFill([
            'profile_photo_path' => $path,
        ])->save();

        return response()->json([
            'message' => 'Profile photo updated successfully.',
            'avatar' => [
                'path' => $path,
                'url' => $this->publicAssetUrl($path),
            ],
            'user' => $this->serializeUserProfile($user->fresh()),
        ]);
    }

    /** Back to no photo: the app shows its default picture again. */
    public function removeAvatar(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        MediaStorage::deleteMedia($user->profile_photo_path);
        $user->forceFill(['profile_photo_path' => null])->save();

        return response()->json([
            'message' => 'Profile photo removed.',
            'user' => $this->serializeUserProfile($user->fresh()),
        ]);
    }

    public function changePassword(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'current_password' => ['required', 'string'],
            'new_password' => PasswordRules::rules(),
        ]);

        /** @var User $user */
        $user = $request->user();
        if (! Hash::check($validated['current_password'], (string) $user->password)) {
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
            'message' => 'Password changed successfully.',
            'ok' => true,
        ]);
    }

    public function notificationSettings(Request $request): JsonResponse
    {
        $settings = $this->ensureNotificationSettings($request->user()->id);

        return response()->json($this->formatNotificationSettings($settings));
    }

    public function updateNotificationSettings(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'push_enabled' => ['nullable', 'boolean'],
            'email_enabled' => ['nullable', 'boolean'],
            'sms_enabled' => ['nullable', 'boolean'],
            'marketing_enabled' => ['nullable', 'boolean'],
            'login_alerts' => ['nullable', 'boolean'],
            'transaction_alerts' => ['nullable', 'boolean'],
            'promo_alerts' => ['nullable', 'boolean'],
            'email_alerts' => ['nullable', 'boolean'],
            'sms_alerts' => ['nullable', 'boolean'],
            'channels' => ['nullable', 'array'],
            'channels.*.push' => ['nullable', 'boolean'],
            'channels.*.email' => ['nullable', 'boolean'],
            'quiet_hours' => ['nullable', 'array'],
            'quiet_hours.enabled' => ['nullable', 'boolean'],
            'quiet_hours.from' => ['nullable', 'date_format:H:i'],
            'quiet_hours.to' => ['nullable', 'date_format:H:i'],
            'quiet_hours.tz' => ['nullable', 'timezone'],
            'low_balance' => ['nullable', 'array'],
            'low_balance.enabled' => ['nullable', 'boolean'],
            'low_balance.threshold' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
            'low_balance.currency' => ['nullable', 'string', 'between:3,4'],
            'large_payment' => ['nullable', 'array'],
            'large_payment.enabled' => ['nullable', 'boolean'],
            'large_payment.threshold' => ['nullable', 'numeric', 'min:0', 'max:100000000'],
            'large_payment.currency' => ['nullable', 'string', 'between:3,4'],
        ]);

        $settings = $this->ensureNotificationSettings($request->user()->id);

        $updates = [];
        if (array_key_exists('push_enabled', $validated)) {
            $updates['push_enabled'] = (bool) $validated['push_enabled'];
        }
        if (array_key_exists('email_enabled', $validated)) {
            $updates['email_enabled'] = (bool) $validated['email_enabled'];
        }
        if (array_key_exists('sms_enabled', $validated)) {
            $updates['sms_enabled'] = (bool) $validated['sms_enabled'];
        }
        if (array_key_exists('marketing_enabled', $validated)) {
            $updates['marketing_enabled'] = (bool) $validated['marketing_enabled'];
        }
        if (array_key_exists('login_alerts', $validated)) {
            $updates['login_alerts'] = (bool) $validated['login_alerts'];
        }
        if (array_key_exists('transaction_alerts', $validated)) {
            $updates['transaction_alerts'] = (bool) $validated['transaction_alerts'];
        }
        if (array_key_exists('promo_alerts', $validated)) {
            $updates['promo_alerts'] = (bool) $validated['promo_alerts'];
            $updates['marketing_enabled'] = (bool) $validated['promo_alerts'];
        }
        if (array_key_exists('email_alerts', $validated)) {
            $updates['email_enabled'] = (bool) $validated['email_alerts'];
        }
        if (array_key_exists('sms_alerts', $validated)) {
            $updates['sms_enabled'] = (bool) $validated['sms_alerts'];
        }

        $preferences = $this->mergeNotificationPreferences(
            is_array($settings->preferences) ? $settings->preferences : [],
            $validated,
        );
        if ($preferences !== null) {
            $updates['preferences'] = $preferences;
        }

        if ($updates !== []) {
            $settings->update($updates);
        }

        return response()->json($this->formatNotificationSettings($settings->fresh()));
    }

    public function notifications(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'filter' => ['nullable', 'string', 'in:all,unread,read'],
            'category' => ['nullable', 'string', 'in:all,transactions,security,offers,system'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:200'],
        ]);

        $filter = strtolower((string) ($validated['filter'] ?? 'all'));
        $category = strtolower((string) ($validated['category'] ?? 'all'));
        $limit = (int) ($validated['limit'] ?? 100);
        $userId = (int) $request->user()->id;

        $baseQuery = UserNotification::query()->where('user_id', $userId);
        $totalCount = (clone $baseQuery)->count();
        $unreadCount = (clone $baseQuery)->whereNull('read_at')->count();

        if ($filter === 'unread') {
            $baseQuery->whereNull('read_at');
        } elseif ($filter === 'read') {
            $baseQuery->whereNotNull('read_at');
        }

        $fetchLimit = max($limit, 100);
        $items = (clone $baseQuery)
            ->latest('id')
            ->limit($fetchLimit)
            ->get()
            ->map(function (UserNotification $item): array {
                $meta = is_array($item->meta) ? $item->meta : [];
                $resolvedCategory = $this->resolveNotificationCategory($item, $meta);

                return [
                    'id' => $item->id,
                    'title' => $item->title,
                    'message' => $item->message,
                    'details' => $item->message,
                    'category' => $resolvedCategory,
                    'type' => isset($meta['type']) ? (string) $meta['type'] : null,
                    'created_at' => optional($item->created_at)?->toIso8601String(),
                    'created_at_diff' => optional($item->created_at)?->diffForHumans(),
                    'read_at' => optional($item->read_at)?->toIso8601String(),
                    'meta' => $item->meta,
                ];
            });

        if ($category !== 'all') {
            $items = $items
                ->filter(fn (array $row): bool => strtolower((string) ($row['category'] ?? '')) === $category)
                ->values();
        }

        $items = $items
            ->take($limit)
            ->values()
            ->all();

        return response()->json([
            'notifications' => $items,
            'meta' => [
                'total' => (int) $totalCount,
                'unread' => (int) $unreadCount,
                'read' => max((int) $totalCount - (int) $unreadCount, 0),
                'returned' => count($items),
                'filter' => $filter,
                'category' => $category,
            ],
        ]);
    }

    public function notificationRead(Request $request, int $id): JsonResponse
    {
        $item = UserNotification::query()
            ->where('user_id', $request->user()->id)
            ->where('id', $id)
            ->firstOrFail();

        if (! $item->read_at) {
            $item->update([
                'read_at' => now(),
            ]);
        }

        $unread = UserNotification::query()
            ->where('user_id', $request->user()->id)
            ->whereNull('read_at')
            ->count();

        return response()->json([
            'ok' => true,
            'id' => $item->id,
            'read_at' => optional($item->fresh()->read_at)?->toIso8601String(),
            'unread' => (int) $unread,
        ]);
    }

    public function notificationReadAll(Request $request): JsonResponse
    {
        $updated = UserNotification::query()
            ->where('user_id', $request->user()->id)
            ->whereNull('read_at')
            ->update([
                'read_at' => now(),
            ]);

        $unread = UserNotification::query()
            ->where('user_id', $request->user()->id)
            ->whereNull('read_at')
            ->count();

        return response()->json([
            'ok' => true,
            'updated_count' => (int) $updated,
            'unread' => (int) $unread,
        ]);
    }

    public function activeDevices(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $current = $user->currentAccessToken();
        $currentTokenId = (int) ($current?->getKey() ?? 0);
        $currentInstall = $current?->getAttribute('install_id');

        $fingerprintInstalls = TrustedDevice::query()->where('user_id', $user->id)->active()
            ->whereNotNull('install_id')->pluck('install_id')->all();
        $countryNames = Country::query()->pluck('name', 'code')->all();

        // One row per phone: its sessions share an install ID. Older sessions without one stand alone.
        $devices = $user->tokens()
            ->orderByDesc('last_used_at')
            ->orderByDesc('id')
            ->get()
            ->groupBy(fn (PersonalAccessToken $token): string => $token->getAttribute('install_id') ?: 'session-'.$token->id)
            ->map(function ($sessions) use ($currentTokenId, $currentInstall, $fingerprintInstalls, $countryNames): array {
                /** @var PersonalAccessToken $latest */
                $latest = $sessions->first();
                $install = $latest->getAttribute('install_id');
                $lastActiveAt = $latest->last_used_at ?? $latest->created_at;
                $country = strtoupper((string) $latest->getAttribute('country_code'));

                return [
                    'id' => $latest->id,
                    'name' => $latest->getAttribute('device_name') ?: $this->deviceNameFromToken($latest),
                    'platform' => $latest->getAttribute('platform') ?: $this->platformFromToken($latest),
                    'location' => $country !== '' ? ($countryNames[$country] ?? $country) : 'Unknown',
                    'last_active_at' => optional($lastActiveAt)?->toIso8601String(),
                    'last_active' => optional($lastActiveAt)?->diffForHumans(),
                    'fingerprint_login' => $install !== null && in_array($install, $fingerprintInstalls, true),
                    'current' => $sessions->contains(fn ($token) => (int) $token->id === $currentTokenId)
                        || ($currentInstall !== null && $install === $currentInstall),
                ];
            })
            ->sortByDesc('current')
            ->values()
            ->all();

        return response()->json([
            'devices' => $devices,
            'current_device_id' => $currentTokenId > 0 ? $currentTokenId : null,
        ]);
    }

    public function revokeDevice(Request $request, int $id): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $target = $user->tokens()->where('id', $id)->first();
        if (! $target instanceof PersonalAccessToken) {
            return response()->json([
                'message' => 'Device session not found.',
            ], 404);
        }

        // Every session on that phone and its fingerprint key: it can't come back without the password.
        $revoked = DeviceSessions::signOutDevice($user, $target);

        return response()->json([
            'ok' => true,
            'revoked_device_id' => $id,
            'revoked_count' => $revoked,
        ]);
    }

    public function revokeAllDevices(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $current = $user->currentAccessToken();
        $current = $current instanceof PersonalAccessToken ? $current : null;

        $revoked = DeviceSessions::signOutOthers($user, $current);

        return response()->json([
            'ok' => true,
            'revoked_count' => $revoked,
            'current_device_id' => $current?->getKey(),
        ]);
    }

    public function appPreferences(Request $request): JsonResponse
    {
        $settings = UserAppPreference::query()->firstOrCreate(
            ['user_id' => $request->user()->id],
            [
                'currency' => 'USD',
                'theme' => 'system',
                'language' => 'en',
                'balance_hidden' => false,
                'haptics_enabled' => true,
            ],
        );

        return response()->json([
            'preferences' => [
                'currency' => strtoupper((string) $settings->currency),
                'theme' => (string) $settings->theme,
                'language' => strtolower((string) ($settings->language ?: 'en')),
                'balance_hidden' => (bool) $settings->balance_hidden,
                'haptics_enabled' => (bool) $settings->haptics_enabled,
            ],
        ]);
    }

    public function updateAppPreferences(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'currency' => ['nullable', 'string', 'in:USD,EUR,GBP,BDT'],
            'theme' => ['nullable', 'string', 'in:light,dark,system'],
            'language' => ['nullable', 'string', 'in:en,bn'],
            'balance_hidden' => ['nullable', 'boolean'],
            'haptics_enabled' => ['nullable', 'boolean'],
        ]);

        $settings = UserAppPreference::query()->firstOrCreate(
            ['user_id' => $request->user()->id],
            [
                'currency' => 'USD',
                'theme' => 'system',
                'language' => 'en',
                'balance_hidden' => false,
                'haptics_enabled' => true,
            ],
        );

        $updates = [];
        $nextCurrency = strtoupper((string) ($settings->currency ?: 'USD'));
        if (array_key_exists('currency', $validated)) {
            $nextCurrency = strtoupper((string) $validated['currency']);
            $updates['currency'] = $nextCurrency;
        }
        if (array_key_exists('theme', $validated)) {
            $updates['theme'] = (string) $validated['theme'];
        }
        if (array_key_exists('language', $validated)) {
            $updates['language'] = strtolower((string) $validated['language']);
        }
        if (array_key_exists('balance_hidden', $validated)) {
            $updates['balance_hidden'] = (bool) $validated['balance_hidden'];
        }
        if (array_key_exists('haptics_enabled', $validated)) {
            $updates['haptics_enabled'] = (bool) $validated['haptics_enabled'];
        }

        if ($updates !== []) {
            $settings->update($updates);
        }

        $fresh = $settings->fresh();
        // The currency preference only changes how balances are displayed. It
        // must never move money: converting a user's funds is a separate,
        // explicit action with a quoted rate.
        $walletSummary = $this->walletFlow->summarizeWallets($request->user(), $nextCurrency);
        $activeCurrency = (string) ($walletSummary['active_currency'] ?? $nextCurrency);
        $wallet = is_array($walletSummary['wallet'] ?? null) ? $walletSummary['wallet'] : [];

        return response()->json([
            'preferences' => [
                'currency' => strtoupper((string) ($fresh?->currency ?? 'USD')),
                'theme' => (string) ($fresh?->theme ?? 'system'),
                'language' => strtolower((string) (($fresh?->language ?? 'en'))),
                'balance_hidden' => (bool) ($fresh?->balance_hidden ?? false),
                'haptics_enabled' => (bool) ($fresh?->haptics_enabled ?? true),
            ],
            'wallet' => [
                'available_balance' => (float) ($wallet['available_balance'] ?? 0),
                'current_balance' => (float) ($wallet['current_balance'] ?? 0),
                'ledger_balance' => (float) ($wallet['ledger_balance'] ?? 0),
                'currency' => (string) ($wallet['currency'] ?? $activeCurrency),
                'status' => (string) ($wallet['status'] ?? 'active'),
            ],
            'wallets' => $walletSummary['wallets'],
            'supported_currencies' => $walletSummary['supported_currencies'],
            'active_currency' => $activeCurrency,
            'total_balance' => (float) ($walletSummary['total_balance'] ?? 0),
        ]);
    }

    public function privacySettings(Request $request): JsonResponse
    {
        $settings = UserPrivacyPreference::query()->firstOrCreate(
            ['user_id' => $request->user()->id],
            [
                'data_sharing_enabled' => false,
                'analytics_enabled' => true,
                'personalized_ads_enabled' => false,
            ],
        );

        return response()->json([
            'settings' => [
                'data_sharing_enabled' => (bool) $settings->data_sharing_enabled,
                'analytics_enabled' => (bool) $settings->analytics_enabled,
                'personalized_ads_enabled' => (bool) $settings->personalized_ads_enabled,
                'last_data_export_requested_at' => optional($settings->last_data_export_requested_at)?->toIso8601String(),
            ],
        ]);
    }

    public function updatePrivacySettings(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'data_sharing_enabled' => ['nullable', 'boolean'],
            'analytics_enabled' => ['nullable', 'boolean'],
            'personalized_ads_enabled' => ['nullable', 'boolean'],
        ]);

        $settings = UserPrivacyPreference::query()->firstOrCreate(
            ['user_id' => $request->user()->id],
            [
                'data_sharing_enabled' => false,
                'analytics_enabled' => true,
                'personalized_ads_enabled' => false,
            ],
        );

        if ($validated !== []) {
            $settings->update($validated);
        }

        return response()->json([
            'settings' => [
                'data_sharing_enabled' => (bool) $settings->fresh()->data_sharing_enabled,
                'analytics_enabled' => (bool) $settings->analytics_enabled,
                'personalized_ads_enabled' => (bool) $settings->personalized_ads_enabled,
                'last_data_export_requested_at' => optional($settings->last_data_export_requested_at)?->toIso8601String(),
            ],
        ]);
    }

    public function requestPrivacyDataExport(Request $request): JsonResponse
    {
        $settings = UserPrivacyPreference::query()->firstOrCreate(
            ['user_id' => $request->user()->id],
            [
                'data_sharing_enabled' => false,
                'analytics_enabled' => true,
                'personalized_ads_enabled' => false,
            ],
        );

        $settings->update([
            'last_data_export_requested_at' => now(),
        ]);

        $this->notifications->notify(
            $request->user(),
            'Data export requested',
            'Your personal data export request was received and will be prepared shortly.',
            [
                'type' => 'privacy_data_export',
                'category' => 'system',
            ],
            [
                'category' => 'system',
                'type' => 'privacy_data_export',
            ],
        );

        return response()->json([
            'ok' => true,
            'status' => 'queued',
            'requested_at' => now()->toIso8601String(),
            'message' => 'Data export request submitted successfully.',
        ]);
    }

    public function statements(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'period' => ['nullable', 'string', 'in:monthly,custom'],
            'month' => ['nullable', 'integer', 'between:1,12'],
            'year' => ['nullable', 'integer', 'min:2020', 'max:2100'],
            'from' => ['required_if:period,custom', 'date_format:Y-m-d'],
            'to' => ['required_if:period,custom', 'date_format:Y-m-d', 'after_or_equal:from'],
            'direction' => ['nullable', 'string', 'in:all,credit,debit'],
            'category' => ['nullable', 'string', 'in:all,wallet,payments,banking,growth'],
            'status' => ['nullable', 'string', 'in:all,pending,completed,failed'],
            'search' => ['nullable', 'string', 'max:120'],
            'order' => ['nullable', 'string', 'in:latest,oldest'],
            'display_currency' => ['nullable', 'string', 'in:USD,EUR,GBP,BDT'],
            'page' => ['nullable', 'integer', 'min:1'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        return response()->json(
            $this->statementService->buildStatement($request->user(), $validated),
        );
    }

    /**
     * Issues a statement for a period: the server works out the figures, gives it a number and a
     * seal only NyZen can make, and keeps the record so a copy can be checked on the website.
     */
    public function issueStatement(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'period' => ['nullable', 'string', 'in:monthly,custom'],
            'month' => ['nullable', 'integer', 'between:1,12'],
            'year' => ['nullable', 'integer', 'min:2020', 'max:2100'],
            'from' => ['required_if:period,custom', 'date_format:Y-m-d'],
            'to' => ['required_if:period,custom', 'date_format:Y-m-d', 'after_or_equal:from'],
            'display_currency' => ['nullable', 'string', 'in:USD,EUR,GBP,BDT'],
        ]);

        /** @var User $user */
        $user = $request->user();
        $summary = $this->statementService->buildStatement($user, $validated + ['limit' => 1])['summary'];
        $start = substr((string) $summary['period_start'], 0, 10);
        $end = substr((string) $summary['period_end'], 0, 10);
        $currency = strtoupper((string) $summary['display_currency']);
        $figures = [
            (float) $summary['opening_balance'],
            (float) $summary['closing_balance'],
            (float) $summary['total_credit_amount'],
            (float) $summary['total_debit_amount'],
        ];

        do {
            $statementNo = 'NZS-'.str_replace('-', '', substr($start, 0, 7)).'-'.strtoupper(Str::random(6));
        } while (StatementIssue::query()->where('statement_no', $statementNo)->exists());

        $issue = StatementIssue::query()->create([
            'statement_no' => $statementNo,
            'user_id' => $user->id,
            'currency' => $currency,
            'period_start' => $start,
            'period_end' => $end,
            'opening_balance' => $figures[0],
            'closing_balance' => $figures[1],
            'money_in' => $figures[2],
            'money_out' => $figures[3],
            'transaction_count' => (int) $summary['total_transaction_count'],
            'seal' => StatementIssue::sealFor($statementNo, (int) $user->id, $currency, $start, $end, $figures),
        ]);

        $site = rtrim((string) config('services.site.url', 'https://nyzen.one'), '/');

        return response()->json([
            'statement_no' => $issue->statement_no,
            'seal' => $issue->seal,
            'verify_url' => $site.'/verify/statement?no='.urlencode($issue->statement_no).'&seal='.$issue->seal,
            'currency' => $currency,
            'period_start' => $start,
            'period_end' => $end,
            'opening_balance' => $figures[0],
            'closing_balance' => $figures[1],
            'money_in' => $figures[2],
            'money_out' => $figures[3],
            'transaction_count' => $issue->transaction_count,
        ], 201);
    }

    public function statementPreferences(Request $request): JsonResponse
    {
        return response()->json([
            'preferences' => $this->statementService->getPreferences($request->user()),
        ]);
    }

    public function updateStatementPreferences(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'statement_email' => ['nullable', 'email:rfc,dns', 'max:190'],
            'statement_auto_send' => ['nullable', 'boolean'],
        ]);

        return response()->json([
            'preferences' => $this->statementService->updatePreferences($request->user(), $validated),
        ]);
    }

    public function emailStatement(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['nullable', 'email:rfc,dns', 'max:190'],
            'period' => ['nullable', 'string', 'in:monthly,custom'],
            'month' => ['nullable', 'integer', 'between:1,12'],
            'year' => ['nullable', 'integer', 'min:2020', 'max:2100'],
            'from' => ['required_if:period,custom', 'date_format:Y-m-d'],
            'to' => ['required_if:period,custom', 'date_format:Y-m-d', 'after_or_equal:from'],
            'direction' => ['nullable', 'string', 'in:all,credit,debit'],
            'category' => ['nullable', 'string', 'in:all,wallet,payments,banking,growth'],
            'status' => ['nullable', 'string', 'in:all,pending,completed,failed'],
            'search' => ['nullable', 'string', 'max:120'],
            'order' => ['nullable', 'string', 'in:latest,oldest'],
            'display_currency' => ['nullable', 'string', 'in:USD,EUR,GBP,BDT'],
        ]);

        return response()->json(
            $this->statementService->emailStatement($request->user(), $validated),
        );
    }

    public function deleteAccount(Request $request, AccountClosure $closure): JsonResponse
    {
        $validated = $request->validate([
            'pin' => ['nullable', 'string'],
            'reason' => ['nullable', 'string', 'max:190'],
            'feedback' => ['nullable', 'string', 'max:500'],
        ]);

        /** @var User $user */
        $user = $request->user();
        if ($user->transaction_pin) {
            TransactionPin::verify($user, trim((string) ($validated['pin'] ?? '')));
        }

        $closure->close($user, $validated['reason'] ?? null, 'app');

        return response()->json([
            'ok' => true,
        ]);
    }

    public function checkUser(Request $request): JsonResponse
    {
        return $this->checkByRole($request, 'user');
    }

    public function checkMerchant(Request $request): JsonResponse
    {
        return $this->checkByRole($request, 'merchant');
    }

    public function addDeviceToken(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'token' => ['required', 'string', 'max:255'],
            'platform' => ['nullable', 'string', 'max:30'],
        ]);

        $token = UserDeviceToken::query()->firstOrCreate(
            [
                'user_id' => $request->user()->id,
                'token' => $validated['token'],
            ],
            [
                'platform' => $validated['platform'] ?? null,
            ],
        );

        if (isset($validated['platform'])) {
            $token->update([
                'platform' => $validated['platform'],
            ]);
        }

        return response()->json([
            'ok' => true,
        ]);
    }

    private function checkByRole(Request $request, string $role): JsonResponse
    {
        $validated = $request->validate([
            'identifier' => ['nullable', 'string', 'max:190'],
            'email' => ['nullable', 'email', 'max:190'],
            'username' => ['nullable', 'string', 'max:40'],
            'mobile' => ['nullable', 'string', 'max:25'],
        ]);

        $identifier = trim((string) ($validated['identifier'] ?? ''));
        $email = strtolower(trim((string) ($validated['email'] ?? '')));
        $username = strtolower(trim((string) ($validated['username'] ?? '')));
        $mobile = trim((string) ($validated['mobile'] ?? ''));

        $query = User::query()->where('role', $role);
        if ($identifier !== '') {
            $query->where(function ($builder) use ($identifier): void {
                $builder->where('email', strtolower($identifier))
                    ->orWhereRaw('LOWER(username) = ?', [strtolower(ltrim($identifier, '@'))])
                    ->orWhere('phone', $identifier)
                    ->orWhereRaw("REPLACE(phone, '+', '') = ?", [ltrim($identifier, '+')]);
            });
        } else {
            if ($email !== '') {
                $query->where('email', $email);
            }
            if ($username !== '') {
                $query->whereRaw('LOWER(username) = ?', [ltrim($username, '@')]);
            }
            if ($mobile !== '') {
                $query->where(function ($builder) use ($mobile): void {
                    $builder->where('phone', $mobile)
                        ->orWhereRaw("REPLACE(phone, '+', '') = ?", [ltrim($mobile, '+')]);
                });
            }
        }

        $user = $query->first();

        return response()->json([
            'exists' => (bool) $user,
            'user' => $user ? [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'username' => $user->username,
                'mobile' => $user->phone,
                'role' => $user->role,
            ] : null,
        ]);
    }

    private function ensureNotificationSettings(int $userId): UserNotificationSetting
    {
        return UserNotificationSetting::query()->firstOrCreate(
            [
                'user_id' => $userId,
            ],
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
    }

    /**
     * @param  array<string,mixed>  $meta
     */
    private function resolveNotificationCategory(UserNotification $item, array $meta): string
    {
        $fromMeta = strtolower(trim((string) ($meta['category'] ?? '')));
        if (in_array($fromMeta, ['transactions', 'security', 'offers', 'system'], true)) {
            return $fromMeta;
        }

        $text = strtolower(trim((string) $item->title.' '.(string) $item->message));
        if (preg_match('/login|sign-in|sign in|password|pin|security|device|biometric/', $text)) {
            return 'security';
        }
        if (preg_match('/payment|pay|transfer|send|receive|cash|add money|bill|top\\s?up|airtime|withdraw/', $text)) {
            return 'transactions';
        }
        if (preg_match('/offer|reward|coupon|promo|cashback|discount/', $text)) {
            return 'offers';
        }

        return 'system';
    }

    /**
     * @return array<string, mixed>
     */
    /**
     * Folds the detailed choices (per-topic channels, quiet hours, smart alerts) into the stored document.
     *
     * @param  array<string, mixed>  $current
     * @param  array<string, mixed>  $validated
     * @return array<string, mixed>|null Null when nothing detailed was sent.
     */
    private function mergeNotificationPreferences(array $current, array $validated): ?array
    {
        $touched = false;
        $topics = ['money', 'requests', 'cards', 'security', 'statements', 'offers'];

        if (is_array($validated['channels'] ?? null)) {
            $touched = true;
            foreach ($topics as $topic) {
                $channel = $validated['channels'][$topic] ?? null;
                if (! is_array($channel)) {
                    continue;
                }
                $current['channels'][$topic] = [
                    // Security alerts always reach the phone.
                    'push' => $topic === 'security' ? true : (bool) ($channel['push'] ?? true),
                    'email' => (bool) ($channel['email'] ?? false),
                ];
            }
        }

        if (is_array($validated['quiet_hours'] ?? null)) {
            $touched = true;
            $quiet = $validated['quiet_hours'];
            $current['quiet_hours'] = [
                'enabled' => (bool) ($quiet['enabled'] ?? false),
                'from' => (string) ($quiet['from'] ?? '22:00'),
                'to' => (string) ($quiet['to'] ?? '07:00'),
                'tz' => (string) ($quiet['tz'] ?? ($current['quiet_hours']['tz'] ?? config('app.timezone', 'UTC'))),
            ];
        }

        foreach (['low_balance', 'large_payment'] as $key) {
            if (! is_array($validated[$key] ?? null)) {
                continue;
            }
            $touched = true;
            $current[$key] = [
                'enabled' => (bool) ($validated[$key]['enabled'] ?? false),
                'threshold' => round((float) ($validated[$key]['threshold'] ?? 0), 2),
                'currency' => strtoupper((string) ($validated[$key]['currency'] ?? ($current[$key]['currency'] ?? 'USD'))),
            ];
        }

        return $touched ? $current : null;
    }

    private function formatNotificationSettings(UserNotificationSetting $settings): array
    {
        $payload = [
            'push_enabled' => (bool) $settings->push_enabled,
            'email_enabled' => (bool) $settings->email_enabled,
            'sms_enabled' => (bool) $settings->sms_enabled,
            'marketing_enabled' => (bool) $settings->marketing_enabled,
            'login_alerts' => (bool) $settings->login_alerts,
            'transaction_alerts' => (bool) $settings->transaction_alerts,
            'promo_alerts' => (bool) $settings->promo_alerts,
        ];

        return array_merge($payload, [
            'push_alerts' => $payload['push_enabled'],
            'email_alerts' => $payload['email_enabled'],
            'sms_alerts' => $payload['sms_enabled'],
            'pushAlerts' => $payload['push_enabled'],
            'loginAlerts' => $payload['login_alerts'],
            'transactionAlerts' => $payload['transaction_alerts'],
            'promoAlerts' => $payload['promo_alerts'],
            'emailAlerts' => $payload['email_enabled'],
            'smsAlerts' => $payload['sms_enabled'],
        ], array_filter([
            'channels' => $settings->preferences['channels'] ?? null,
            'quiet_hours' => $settings->preferences['quiet_hours'] ?? null,
            'low_balance' => $settings->preferences['low_balance'] ?? null,
            'large_payment' => $settings->preferences['large_payment'] ?? null,
        ], fn ($value) => $value !== null));
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeUserProfile(User $user): array
    {
        $user->loadMissing('wallets');
        $walletSummary = $this->walletFlow->summarizeWallets($user);
        $activeCurrency = (string) ($walletSummary['active_currency'] ?? 'USD');
        $wallet = is_array($walletSummary['wallet'] ?? null) ? $walletSummary['wallet'] : [];

        [$fallbackFirst, $fallbackLast] = $this->splitName((string) $user->name);
        $firstName = trim((string) $user->firstname) !== '' ? trim((string) $user->firstname) : $fallbackFirst;
        $lastName = trim((string) $user->lastname) !== '' ? trim((string) $user->lastname) : $fallbackLast;
        $countryCode = strtoupper(trim((string) ($user->country_code ?? '')));
        $country = $countryCode !== ''
            ? Country::query()->whereRaw('UPPER(code) = ?', [$countryCode])->first()
            : null;
        $kycStatus = KycSubmission::effectiveStatusForUser((int) $user->id);
        $kv = $this->resolveKycFlag($kycStatus);
        $avatarUrl = $this->publicAssetUrl($user->profile_photo_path);
        $sv = trim((string) $user->phone) !== '' ? 1 : 0;
        $ev = trim((string) $user->email) !== '' ? 1 : 0;
        $completeness = $this->profileCompleteness($user, $kv);

        return [
            'id' => $user->id,
            'name' => $user->name,
            'firstname' => $firstName,
            'lastname' => $lastName,
            'username' => $user->username,
            'email' => $user->email,
            'mobile' => $user->phone,
            'phone' => $user->phone,
            'dial_code' => $country?->dial_code,
            'country_code' => $countryCode !== '' ? $countryCode : null,
            'country_name' => $country?->name,
            'address' => $user->address,
            'city' => $user->city,
            'state' => $user->state,
            'zip' => $user->zip,
            'gender' => $user->gender,
            'profile_photo_path' => $user->profile_photo_path,
            'image' => $avatarUrl,
            'avatar' => $avatarUrl,
            'image_url' => $avatarUrl,
            'profile_image' => $avatarUrl,
            'image_src' => $avatarUrl,
            'balance' => (float) ($wallet['available_balance'] ?? 0),
            'active_currency' => $activeCurrency,
            // When the account was opened, for "Member since" on the profile.
            'member_since' => $user->created_at?->toIso8601String(),
            'kv' => $kv,
            'sv' => $sv,
            'ev' => $ev,
            'profile_complete_percent' => (int) ($completeness['percent'] ?? 0),
            'profile_completeness' => $completeness,
            'wallet_count' => ! empty($wallet['id']) ? 1 : 0,
            'card_count' => $user->virtualCards()->count(),
            'created_at' => optional($user->created_at)?->toIso8601String(),
            'wallet' => $wallet ? [
                'id' => $wallet['id'] ?? null,
                'balance' => (float) ($wallet['available_balance'] ?? 0),
                'currency' => (string) ($wallet['currency'] ?? $activeCurrency),
                'status' => (string) ($wallet['status'] ?? 'active'),
            ] : null,
            'wallets' => $walletSummary['wallets'],
            'supported_currencies' => $walletSummary['supported_currencies'],
        ];
    }

    /**
     * @return array{0:string,1:string}
     */
    private function splitName(string $name): array
    {
        $parts = preg_split('/\s+/', trim($name)) ?: [];
        $parts = array_values(array_filter($parts, static fn ($part) => $part !== ''));

        if ($parts === []) {
            return ['', ''];
        }

        $first = (string) ($parts[0] ?? '');
        $last = (string) implode(' ', array_slice($parts, 1));

        return [$first, $last];
    }

    private function resolveKycFlag(?string $status): int
    {
        return KycSubmission::appFlag($status);
    }

    private function publicAssetUrl(?string $path): ?string
    {
        return MediaStorage::url($path);
    }

    /**
     * @return array{
     *   percent:int,
     *   profile_complete:int,
     *   next_step:string,
     *   missing:list<string>,
     *   steps:list<array{key:string,label:string,done:bool,score:int,maxScore:int}>
     * }
     */
    private function profileCompleteness(User $user, int $kv): array
    {
        $hasBasic = trim((string) $user->firstname) !== ''
            && trim((string) $user->lastname) !== ''
            && trim((string) $user->email) !== '';
        $hasAddress = trim((string) $user->address) !== ''
            && trim((string) $user->city) !== ''
            && trim((string) $user->state) !== ''
            && trim((string) $user->zip) !== '';
        $hasPin = ! empty($user->transaction_pin);
        $hasKyc = $kv === 1;

        $steps = [
            ['key' => 'basic_profile', 'label' => 'Basic Profile', 'done' => $hasBasic, 'score' => $hasBasic ? 25 : 0, 'maxScore' => 25],
            ['key' => 'address', 'label' => 'Address Information', 'done' => $hasAddress, 'score' => $hasAddress ? 25 : 0, 'maxScore' => 25],
            ['key' => 'transaction_pin', 'label' => 'Transaction PIN', 'done' => $hasPin, 'score' => $hasPin ? 25 : 0, 'maxScore' => 25],
            ['key' => 'kyc', 'label' => 'KYC Verification', 'done' => $hasKyc, 'score' => $hasKyc ? 25 : 0, 'maxScore' => 25],
        ];

        $percent = (int) array_sum(array_map(static fn (array $step): int => $step['score'], $steps));
        if (! $hasKyc && $percent >= 100) {
            $percent = 90;
        }

        $missing = [];
        if (! $hasBasic) {
            if (trim((string) $user->firstname) === '') {
                $missing[] = 'firstname';
            }
            if (trim((string) $user->lastname) === '') {
                $missing[] = 'lastname';
            }
            if (trim((string) $user->email) === '') {
                $missing[] = 'email';
            }
        }
        if (! $hasAddress) {
            if (trim((string) $user->address) === '') {
                $missing[] = 'address';
            }
            if (trim((string) $user->city) === '') {
                $missing[] = 'city';
            }
            if (trim((string) $user->state) === '') {
                $missing[] = 'state';
            }
            if (trim((string) $user->zip) === '') {
                $missing[] = 'zip';
            }
        }
        if (! $hasPin) {
            $missing[] = 'transaction_pin';
        }
        if (! $hasKyc) {
            $missing[] = 'kyc';
        }

        $nextStep = ! $hasBasic
            ? 'complete_basic_profile'
            : (! $hasAddress
                ? 'complete_address'
                : (! $hasPin
                    ? 'set_transaction_pin'
                    : (! $hasKyc ? 'complete_kyc' : 'ready')));

        return [
            'percent' => max(0, min(100, $percent)),
            'profile_complete' => $hasKyc ? 1 : 0,
            'next_step' => $nextStep,
            'missing' => $missing,
            'steps' => $steps,
        ];
    }

    private function deviceNameFromToken(PersonalAccessToken $token): string
    {
        $name = trim((string) $token->name);
        if ($name === '') {
            return 'Unknown Device';
        }

        if (str_contains($name, '|')) {
            $parts = explode('|', $name);
            $candidate = trim((string) ($parts[0] ?? ''));
            if ($candidate !== '') {
                return $candidate;
            }
        }

        return $name;
    }

    private function platformFromToken(PersonalAccessToken $token): string
    {
        $name = strtolower(trim((string) $token->name));

        if (str_contains($name, '|')) {
            $parts = explode('|', $name);
            $candidate = strtolower(trim((string) ($parts[1] ?? '')));
            if (in_array($candidate, ['android', 'ios', 'web', 'windows', 'macos'], true)) {
                return $candidate;
            }
        }

        if (str_contains($name, 'android')) {
            return 'android';
        }
        if (str_contains($name, 'ios') || str_contains($name, 'iphone')) {
            return 'ios';
        }
        if (str_contains($name, 'web') || str_contains($name, 'chrome') || str_contains($name, 'firefox')) {
            return 'web';
        }

        return 'unknown';
    }
}
