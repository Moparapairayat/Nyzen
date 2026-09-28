<?php

namespace App\Support;

use App\Models\TrustedDevice;
use App\Models\User;
use Illuminate\Http\Request;
use Laravel\Sanctum\NewAccessToken;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * Sessions belong to a phone. Every sign-in records which install it came from (the app sends a
 * random per-install ID), its name, platform and country, so the device list can show real
 * phones, and signing one out ends its sessions and its fingerprint key together.
 */
class DeviceSessions
{
    /**
     * A new session for this phone. On a refresh, the phone details carry over from the session
     * being replaced when the request doesn't repeat them.
     */
    public static function issue(User $user, Request $request, ?PersonalAccessToken $replacing = null): NewAccessToken
    {
        $token = $user->createToken('mobile');
        $token->accessToken->forceFill([
            'install_id' => self::installId($request) ?? $replacing?->getAttribute('install_id'),
            'device_name' => self::deviceName($request) ?? $replacing?->getAttribute('device_name'),
            'platform' => self::platform($request) ?? $replacing?->getAttribute('platform'),
            'ip_address' => $request->ip(),
            'country_code' => GeoCountry::fromRequest($request) ?? $replacing?->getAttribute('country_code'),
        ])->save();

        return $token;
    }

    /**
     * Signs one phone out: every session it holds, and its fingerprint key, so it can't come
     * straight back in with a fingerprint.
     */
    public static function signOutDevice(User $user, PersonalAccessToken $session): int
    {
        $installId = $session->getAttribute('install_id');
        if (! $installId) {
            $session->delete();

            return 1;
        }

        $count = $user->tokens()->where('install_id', $installId)->delete();
        TrustedDevice::query()->where('user_id', $user->id)->where('install_id', $installId)->active()
            ->update(['revoked_at' => now()]);

        return $count;
    }

    /** Signs out every phone but this one, fingerprint keys included; this phone keeps its own. */
    public static function signOutOthers(User $user, ?PersonalAccessToken $current): int
    {
        $installId = $current?->getAttribute('install_id');

        $count = $user->tokens()
            ->when($current !== null, fn ($query) => $query->whereKeyNot($current->getKey()))
            ->when($installId, fn ($query) => $query->where(fn ($q) => $q->whereNull('install_id')->orWhere('install_id', '!=', $installId)))
            ->delete();

        TrustedDevice::query()->where('user_id', $user->id)->active()
            ->when($installId, fn ($query) => $query->where(fn ($q) => $q->whereNull('install_id')->orWhere('install_id', '!=', $installId)))
            ->update(['revoked_at' => now()]);

        return $count;
    }

    public static function installId(Request $request): ?string
    {
        $value = trim((string) $request->header('X-Install-Id'));

        return preg_match('/^[A-Za-z0-9-]{16,64}$/', $value) === 1 ? $value : null;
    }

    private static function deviceName(Request $request): ?string
    {
        $value = trim(preg_replace('/[^\pL\pN .,\'()+-]/u', '', (string) $request->header('X-Device-Name')) ?? '');

        return $value !== '' ? mb_substr($value, 0, 120) : null;
    }

    private static function platform(Request $request): ?string
    {
        $value = strtolower(trim((string) $request->header('X-Platform')));

        return in_array($value, ['android', 'ios', 'web'], true) ? $value : null;
    }
}
