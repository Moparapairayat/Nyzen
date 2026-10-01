<?php

namespace App\Services;

use App\Models\Country;
use App\Models\KycSubmission;
use App\Models\ProviderSetting;
use App\Models\StrowalletCardholder;
use App\Models\User;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Every Strowallet card needs its owner registered as a card holder first. This registers a
 * customer once, from what NyZen already verified: their profile (name, phone, address) and their
 * identity check at Didit (ID number and type, date of birth, and fresh links to the ID and selfie
 * images). The customer is never asked for any of it again.
 */
class StrowalletCardholderService
{
    private string $publicKey;

    private string $mode;

    public function __construct(
        private readonly StrowalletVirtualCardService $strowallet,
        private readonly DiditService $didit,
    ) {
        $settings = ProviderSetting::resolve();
        $this->publicKey = trim((string) ($settings?->strowallet_public_key ?: config('services.strowallet.public_key', '')));
        $mode = strtolower(trim((string) ($settings?->strowallet_mode ?: config('services.strowallet.mode', 'live'))));
        $this->mode = in_array($mode, ['sandbox', 'test'], true) ? 'sandbox' : 'live';
    }

    /** The customer's card holder registration, made now if it doesn't exist yet. */
    public function ensureFor(User $user): StrowalletCardholder
    {
        $existing = StrowalletCardholder::query()->where('user_id', $user->id)->first();
        if ($existing instanceof StrowalletCardholder && $existing->status === StrowalletCardholder::REGISTERED && $existing->mode === $this->mode) {
            return $existing;
        }

        $email = strtolower(trim((string) $user->email));

        // Already a card holder at Strowallet (an earlier attempt that timed out, say): use it.
        $found = $this->lookup($email);
        if ($found !== null) {
            return $this->remember($user, $email, $found, null);
        }

        $profile = $this->profileFor($user, $email);
        try {
            $response = $this->strowallet->createCardholder($profile);
        } catch (RuntimeException $e) {
            $this->remember($user, $email, null, $e->getMessage());

            throw new RuntimeException('We couldn’t set up your card profile with our card partner. '.$this->reasonFrom($e->getMessage()));
        }

        return $this->remember($user, $email, $response, null);
    }

    /**
     * @return array<string, mixed>|null
     */
    private function lookup(string $email): ?array
    {
        if ($this->publicKey === '' || $this->mode !== 'live') {
            return null;
        }
        try {
            $response = Http::timeout(25)->acceptJson()->get(
                rtrim((string) config('services.strowallet.base_url', 'https://strowallet.com/api/bitvcard'), '/').'/getcardholder/',
                ['public_key' => $this->publicKey, 'customerEmail' => $email],
            );
        } catch (\Throwable) {
            return null;
        }

        return $response->successful() && $response->json('success') !== false ? (array) $response->json() : null;
    }

    /**
     * @param  array<string, mixed>|null  $payload
     */
    private function remember(User $user, string $email, ?array $payload, ?string $error): StrowalletCardholder
    {
        $find = function (array $keys) use ($payload): ?string {
            foreach ($keys as $key) {
                foreach (['', 'data.', 'response.', 'data.cardholder.', 'response.cardholder.'] as $prefix) {
                    $value = data_get($payload ?? [], $prefix.$key);
                    if (is_scalar($value) && trim((string) $value) !== '') {
                        return trim((string) $value);
                    }
                }
            }

            return null;
        };

        $record = StrowalletCardholder::query()->updateOrCreate(
            ['user_id' => $user->id],
            [
                'customer_email' => $email,
                'card_user_id' => $find(['cardUserId', 'card_user_id', 'cardholder_id', 'id']),
                'customer_id' => $find(['customerId', 'customer_id']),
                'mode' => $this->mode,
                'status' => $error === null ? StrowalletCardholder::REGISTERED : StrowalletCardholder::FAILED,
                'last_error' => $error !== null ? mb_substr($error, 0, 250) : null,
            ],
        );

        return $record;
    }

    /**
     * The card holder details, from the customer's profile and their approved identity check.
     *
     * @return array<string, string>
     */
    public function profileFor(User $user, string $email): array
    {
        $kyc = KycSubmission::effectiveForUser((int) $user->id);
        if (! $kyc instanceof KycSubmission || ! KycSubmission::isApprovedStatus((string) $kyc->status)) {
            throw new RuntimeException('Verify your identity before ordering a card.');
        }

        $document = [];
        $portrait = null;
        $sessionId = trim((string) $kyc->provider_session_id);
        if ($sessionId !== '') {
            try {
                $decision = $this->didit->retrieveSessionDecision($sessionId);
                $document = (array) (data_get($decision, 'id_verifications.0') ?? data_get($decision, 'id_verification') ?? []);
                $portrait = data_get($decision, 'liveness_checks.0.reference_image')
                    ?? data_get($decision, 'face_matches.0.source_image')
                    ?? ($document['portrait_image'] ?? null);
            } catch (RuntimeException) {
                // Falls back to what the KYC record and profile hold.
            }
        }

        [$firstName, $lastName] = $this->names($user, $document);
        $address = trim((string) ($user->address ?: ($document['address'] ?? data_get($document, 'parsed_address.street_1') ?? '')));
        $profile = [
            'customerEmail' => $email,
            'firstName' => $firstName,
            'lastName' => $lastName,
            'phoneNumber' => preg_replace('/\D+/', '', (string) $user->phone) ?? '',
            'dateOfBirth' => $this->dateOfBirth($document['date_of_birth'] ?? null, $user->date_of_birth),
            'idType' => $this->idType((string) ($document['document_type'] ?? $kyc->document_type ?? '')),
            'idNumber' => trim((string) ($document['document_number'] ?? $kyc->document_number ?? '')),
            'idImage' => trim((string) ($document['front_image'] ?? $document['full_front_image'] ?? '')),
            'userPhoto' => trim((string) ($portrait ?? '')),
            'line1' => $address,
            'houseNumber' => preg_match('/\d+[A-Za-z]?/', $address, $m) ? $m[0] : '1',
            'city' => trim((string) ($user->city ?: data_get($document, 'parsed_address.city', ''))),
            'state' => trim((string) ($user->state ?: data_get($document, 'parsed_address.region', '') ?: $user->city)),
            'zipCode' => trim((string) ($user->zip ?: data_get($document, 'parsed_address.postal_code', ''))),
            'country' => $this->country((string) $user->country_code),
        ];

        $missing = array_keys(array_filter($profile, fn (string $value): bool => $value === ''));
        if ($missing !== []) {
            $labels = [
                'phoneNumber' => 'phone number', 'dateOfBirth' => 'date of birth', 'idNumber' => 'ID number',
                'idImage' => 'ID photo', 'userPhoto' => 'selfie', 'line1' => 'address', 'city' => 'city',
                'zipCode' => 'postcode', 'country' => 'country', 'firstName' => 'first name', 'lastName' => 'last name',
                'state' => 'state', 'idType' => 'ID type', 'customerEmail' => 'email',
            ];
            $names = implode(', ', array_map(fn (string $key): string => $labels[$key], $missing));

            throw new RuntimeException("Add your {$names} to your profile, then order the card again.");
        }

        return $profile;
    }

    /**
     * @param  array<string, mixed>  $document
     * @return array{0: string, 1: string}
     */
    private function names(User $user, array $document): array
    {
        $first = trim((string) ($document['first_name'] ?? $user->firstname ?? ''));
        $last = trim((string) ($document['last_name'] ?? $user->lastname ?? ''));
        if ($first === '' || $last === '') {
            $parts = preg_split('/\s+/', trim((string) $user->name)) ?: [];
            $first = $first !== '' ? $first : (string) ($parts[0] ?? '');
            $last = $last !== '' ? $last : trim(implode(' ', array_slice($parts, 1)));
        }

        return [$first, $last];
    }

    private function dateOfBirth(mixed $fromDocument, mixed $fromProfile): string
    {
        foreach ([$fromDocument, $fromProfile] as $value) {
            if ($value instanceof \DateTimeInterface) {
                return $value->format('Y-m-d');
            }
            $text = trim((string) $value);
            if ($text !== '' && strtotime($text) !== false) {
                return date('Y-m-d', (int) strtotime($text));
            }
        }

        return '';
    }

    private function idType(string $documentType): string
    {
        $type = strtoupper(trim($documentType));

        return match (true) {
            $type === '' => 'NATIONAL_ID',
            str_starts_with($type, 'P') => 'PASSPORT',
            str_contains($type, 'DRIV') || $type === 'DL' => 'DRIVERS_LICENSE',
            default => 'NATIONAL_ID',
        };
    }

    private function country(string $code): string
    {
        $code = strtoupper(trim($code));
        if ($code === '') {
            return '';
        }
        $name = Country::query()->whereRaw('UPPER(code) = ?', [$code])->value('name');

        return $name !== null ? strtoupper((string) $name) : $code;
    }

    private function reasonFrom(string $message): string
    {
        $message = trim((string) preg_replace('/^Strowallet register card holder failed( with HTTP \d+)?:\s*/', '', $message));

        return $message !== '' ? $message : 'Try again in a moment.';
    }
}
