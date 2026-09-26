<?php

namespace App\Services;

use Firebase\JWT\JWK;
use Firebase\JWT\JWT;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Validation\ValidationException;

/**
 * Checks a sign-in token from Google or Apple the way their documentation requires: signed by
 * one of their published keys, issued by them, for one of NyZen's apps, and not expired. Only
 * then is the person who they say they are.
 */
class SocialIdentityVerifier
{
    private const PROVIDERS = [
        'google' => [
            'keys' => 'https://www.googleapis.com/oauth2/v3/certs',
            'issuers' => ['https://accounts.google.com', 'accounts.google.com'],
            'audiences' => 'services.social.google_client_ids',
        ],
        'apple' => [
            'keys' => 'https://appleid.apple.com/auth/keys',
            'issuers' => ['https://appleid.apple.com'],
            'audiences' => 'services.social.apple_client_ids',
        ],
    ];

    /**
     * @return array{provider: string, subject: string, email: string, first_name: ?string, last_name: ?string}
     *
     * @throws ValidationException when the token does not prove who the person is.
     */
    public function verify(string $provider, string $idToken): array
    {
        $config = self::PROVIDERS[$provider] ?? null;
        $audiences = array_values(array_filter(array_map('trim', explode(',', (string) config($config['audiences'] ?? '', '')))));
        if ($config === null || $audiences === []) {
            throw ValidationException::withMessages(['provider' => ['Signing in with this account is not available yet.']]);
        }

        JWT::$leeway = 60;
        try {
            $claims = (array) JWT::decode($idToken, $this->keys($provider, $config['keys']));
        } catch (\Throwable) {
            // The provider may have rotated its keys since we kept them: fetch them once more.
            Cache::forget('social-jwks:'.$provider);
            try {
                $claims = (array) JWT::decode($idToken, $this->keys($provider, $config['keys']));
            } catch (\Throwable) {
                throw ValidationException::withMessages(['id_token' => ['We couldn’t confirm that sign-in. Please try again.']]);
            }
        }

        $issuerOk = in_array((string) ($claims['iss'] ?? ''), $config['issuers'], true);
        $audienceOk = in_array((string) ($claims['aud'] ?? ''), $audiences, true);
        $email = strtolower(trim((string) ($claims['email'] ?? '')));
        // Google and Apple send true or "true".
        $emailVerified = filter_var($claims['email_verified'] ?? false, FILTER_VALIDATE_BOOLEAN);
        $subject = (string) ($claims['sub'] ?? '');

        if (! $issuerOk || ! $audienceOk || $subject === '') {
            throw ValidationException::withMessages(['id_token' => ['We couldn’t confirm that sign-in. Please try again.']]);
        }
        if ($email === '' || ! $emailVerified) {
            throw ValidationException::withMessages(['id_token' => ['That account has no confirmed email address.']]);
        }

        return [
            'provider' => $provider,
            'subject' => $subject,
            'email' => $email,
            'first_name' => isset($claims['given_name']) ? (string) $claims['given_name'] : null,
            'last_name' => isset($claims['family_name']) ? (string) $claims['family_name'] : null,
        ];
    }

    /**
     * The provider's published signing keys, kept for a few hours; they change rarely and are
     * fetched again when a token names a key we don't have.
     *
     * @return array<string, \Firebase\JWT\Key>
     */
    private function keys(string $provider, string $url): array
    {
        $cacheKey = 'social-jwks:'.$provider;
        $jwks = Cache::remember($cacheKey, now()->addHours(6), fn () => Http::timeout(5)->get($url)->throw()->json());

        return JWK::parseKeySet((array) $jwks, 'RS256');
    }
}
