<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\TrustedDevice;
use App\Models\User;
use App\Services\UserNotificationService;
use App\Support\DeviceSessions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * The phones that may log in with their owner's fingerprint. Turning it on gives this phone a
 * secret it keeps behind the fingerprint; the person is told, and can see and remove every phone.
 */
class TrustedDeviceController extends Controller
{
    public function __construct(private readonly UserNotificationService $notifications) {}

    public function index(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        return response()->json([
            'devices' => TrustedDevice::query()
                ->where('user_id', $user->id)
                ->active()
                ->latest('id')
                ->get()
                ->map(fn (TrustedDevice $device): array => [
                    'id' => $device->device_id,
                    'name' => $device->name,
                    'platform' => $device->platform,
                    'added_at' => $device->created_at?->toIso8601String(),
                    'last_used_at' => $device->last_used_at?->toIso8601String(),
                ])
                ->values(),
        ]);
    }

    /** Turns on fingerprint login for the phone asking. The secret is shown this once. */
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'platform' => ['required', 'string', 'in:android,ios'],
            // A phone turning it on again replaces its own earlier entry.
            'device_id' => ['nullable', 'uuid'],
        ]);

        /** @var User $user */
        $user = $request->user();

        if (! empty($validated['device_id'])) {
            TrustedDevice::query()
                ->where('user_id', $user->id)
                ->where('device_id', $validated['device_id'])
                ->active()
                ->update(['revoked_at' => now()]);
        }

        if (TrustedDevice::query()->where('user_id', $user->id)->active()->count() >= TrustedDevice::MAX_PER_USER) {
            throw ValidationException::withMessages([
                'device' => ['Fingerprint login is on for '.TrustedDevice::MAX_PER_USER.' phones already. Remove one in Security first.'],
            ]);
        }

        $secret = Str::random(64);
        $device = TrustedDevice::query()->create([
            'user_id' => $user->id,
            'device_id' => (string) Str::uuid(),
            // Tied to this phone's install, so signing the phone out also retires its key.
            'install_id' => $this->installOf($user, $request),
            'name' => trim((string) $validated['name']),
            'platform' => (string) $validated['platform'],
            'secret_hash' => hash('sha256', $secret),
        ]);
        $user->forceFill(['biometric_enabled' => true])->save();

        // Someone holding a stolen session could try to turn this on for their own phone: tell
        // the owner every time, so it can be removed at once.
        $this->notifications->notify(
            $user,
            'Fingerprint login turned on',
            "Fingerprint login was turned on for {$device->name}. If this wasn't you, remove it in Security and change your password.",
            ['category' => 'security', 'type' => 'trusted_device_added'],
            ['category' => 'security', 'type' => 'trusted_device_added'],
        );

        return response()->json([
            'device_id' => $device->device_id,
            'secret' => $secret,
        ], 201);
    }

    public function destroy(Request $request, string $deviceId): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $revoked = TrustedDevice::query()
            ->where('user_id', $user->id)
            ->where('device_id', $deviceId)
            ->active()
            ->update(['revoked_at' => now()]);
        abort_if($revoked === 0, 404);

        if (! TrustedDevice::query()->where('user_id', $user->id)->active()->exists()) {
            $user->forceFill(['biometric_enabled' => false])->save();
        }

        return response()->json(['ok' => true]);
    }

    /** The phone this request comes from: its session knows best, the header is the fallback. */
    private function installOf(User $user, Request $request): ?string
    {
        $session = $user->currentAccessToken();
        $install = $session instanceof PersonalAccessToken ? $session->getAttribute('install_id') : null;

        return is_string($install) && $install !== '' ? $install : DeviceSessions::installId($request);
    }
}
