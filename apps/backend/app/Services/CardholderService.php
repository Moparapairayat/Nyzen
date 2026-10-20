<?php

namespace App\Services;

use App\Models\Cardholder;
use App\Models\Country;
use App\Models\KycSubmission;
use App\Models\User;
use App\Support\CountryCodes;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * ZiiroPay's card KYC, which every reloadable card needs first. It is sent once, from what NyZen
 * already verified (the profile, and the identity check at Didit: ID number and type, date of
 * birth, the ID photo) plus the customer's answers to a few questions, then approved by ZiiroPay
 * in its own time. The customer is never asked for any of the verified details again.
 */
class CardholderService
{
    /** Stands in for the ID photo in sandbox when none is on file. */
    private const SANDBOX_ID_IMAGE = 'sandbox:test-id';

    /** A 1x1 PNG: sandbox doesn't look at the photo, only that one is sent. */
    private const SANDBOX_ID_IMAGE_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

    public function __construct(
        private readonly ZiiropayCardService $cards,
        private readonly DiditService $didit,
    ) {}

    /**
     * The customer's approved card KYC. Sent now if it hasn't been; otherwise says why a card has
     * to wait (questions not answered, still being checked, or refused).
     */
    public function ensureFor(User $user): Cardholder
    {
        $mode = $this->mode();
        $email = strtolower(trim((string) $user->email));
        $record = Cardholder::query()->firstOrNew(['user_id' => $user->id]);

        if ($record->exists && $record->status === Cardholder::REGISTERED && $record->mode === $mode && $record->customer_id) {
            return $record;
        }
        if (! $record->hasProfileAnswers()) {
            throw new CardProfileException(CardProfileException::PROFILE_REQUIRED, 'Tell us a little about how you’ll use the card first.');
        }
        if ($record->status === Cardholder::PENDING && $record->mode === $mode && $record->customer_id) {
            return $this->refreshKyc($record);
        }
        if ($record->status === Cardholder::REJECTED && $record->mode === $mode) {
            throw new CardProfileException(CardProfileException::KYC_REJECTED, 'Our card partner couldn’t verify your details. Check your card profile answers and try again.');
        }

        $profile = $this->kycFieldsFor($user, $email, $record);
        try {
            $response = $this->cards->submitCardKyc($profile);
        } catch (RuntimeException $e) {
            $record->fill(['customer_email' => $email, 'mode' => $mode, 'status' => Cardholder::FAILED, 'last_error' => mb_substr($e->getMessage(), 0, 250)])->save();

            throw new RuntimeException('We couldn’t send your card profile to our card partner. '.$this->reasonFrom($e->getMessage()));
        }

        $status = strtolower((string) data_get($response, 'data.status', 'pending'));
        $record->fill([
            'customer_email' => $email,
            'mode' => $mode,
            'customer_id' => (string) data_get($response, 'data.customer_id', ''),
            'kyc_reference' => (string) data_get($response, 'data.reference', ''),
            'kyc_checked_at' => now(),
            'last_error' => null,
            // Sandbox decides nothing, so its answer is taken as approved.
            'status' => $mode === 'sandbox' || $status === 'approved' ? Cardholder::REGISTERED : Cardholder::PENDING,
        ])->save();

        if ($record->status === Cardholder::REGISTERED) {
            return $record;
        }

        throw new CardProfileException(CardProfileException::KYC_PENDING, 'Our card partner is checking your details. We’ll let you know as soon as you can order your card.');
    }

    /**
     * The answers to the card profile questions, saved once. Changing them after a refusal sends
     * a fresh card KYC next time a card is ordered.
     *
     * @param  array{occupation: string, employment_status: string, account_purpose: string, annual_income: int, monthly_volume: int, place_of_birth: string}  $answers
     */
    public function saveProfileAnswers(User $user, array $answers): Cardholder
    {
        $record = Cardholder::query()->firstOrNew(['user_id' => $user->id]);
        $fresh = ! $record->exists || in_array($record->status, [Cardholder::REJECTED, Cardholder::FAILED, Cardholder::ANSWERED], true);
        $record->fill($answers + [
            'customer_email' => strtolower(trim((string) $user->email)),
            'mode' => $this->mode(),
        ]);
        if ($fresh) {
            $record->status = Cardholder::ANSWERED;
            $record->customer_id = null;
            $record->last_error = null;
        }
        $record->save();

        return $record;
    }

    /**
     * Asks ZiiroPay where a sent card KYC stands, and records it. Returns the record once
     * approved; otherwise says why the card has to wait.
     */
    public function refreshKyc(Cardholder $record): Cardholder
    {
        $answer = $this->cards->cardKycStatus($record->customer_email);
        $record->kyc_checked_at = now();
        $status = $answer['status'] ?? 'pending';

        if (in_array($status, ['approved', 'verified', 'active', 'success'], true)) {
            $record->fill([
                'status' => Cardholder::REGISTERED,
                'customer_id' => $answer['customer_id'] ?: $record->customer_id,
            ])->save();

            return $record;
        }
        if (in_array($status, ['rejected', 'declined', 'failed'], true)) {
            $record->fill(['status' => Cardholder::REJECTED])->save();

            throw new CardProfileException(CardProfileException::KYC_REJECTED, 'Our card partner couldn’t verify your details. Check your card profile answers and try again.');
        }
        $record->save();

        throw new CardProfileException(CardProfileException::KYC_PENDING, 'Our card partner is checking your details. We’ll let you know as soon as you can order your card.');
    }

    /**
     * ZiiroPay's card KYC fields: the verified identity, the profile, and the answers.
     *
     * @return array<string, mixed>
     */
    private function kycFieldsFor(User $user, string $email, Cardholder $answers): array
    {
        // In sandbox nothing is really checked, so an identity marked verified by hand (no ID
        // document on file) can still be tried end to end with a test ID. Never live.
        $base = $this->profileFor($user, $email, testDocument: $this->cards->isSandbox());
        $country = strtoupper(trim((string) $user->country_code));
        $dialCode = (string) (Country::query()->whereRaw('UPPER(code) = ?', [$country])->value('dial_code') ?? '');
        $phone = $base['phoneNumber'];
        $dialDigits = ltrim($dialCode, '+');
        if ($dialDigits !== '' && ! str_starts_with($phone, $dialDigits)) {
            $phone = $dialDigits.ltrim($phone, '0');
        }

        $image = $base['idImage'] === self::SANDBOX_ID_IMAGE
            ? self::SANDBOX_ID_IMAGE_BASE64
            : $this->imageAsBase64($base['idImage']);
        if ($image === null) {
            throw new RuntimeException('We couldn’t read the ID photo from your identity check. Verify your identity again, then order the card.');
        }

        return [
            'first_name' => $base['firstName'],
            'last_name' => $base['lastName'],
            'email' => $email,
            'id_number' => $base['idNumber'],
            'id_type' => strtolower($base['idType']) === 'drivers_license' ? 'drivers_license' : (strtolower($base['idType']) === 'passport' ? 'passport' : 'national_id'),
            'id_front_image' => $image,
            'phone_number' => $phone,
            'dial_code' => $dialCode !== '' ? $dialCode : '+'.$dialDigits,
            'date_of_birth' => $base['dateOfBirth'],
            'line1' => $base['line1'],
            'city' => $base['city'],
            'state' => $base['state'],
            'postal_code' => $base['zipCode'],
            'country' => CountryCodes::alpha3($country) ?? $country,
            'occupation' => (string) $answers->occupation,
            'employment_status' => (string) $answers->employment_status,
            'account_purpose' => (string) $answers->account_purpose,
            'annual_salary' => (int) $answers->annual_income,
            'expected_monthly_volume' => (int) $answers->monthly_volume,
            'place_of_birth' => (string) $answers->place_of_birth,
        ];
    }

    /** The ID photo, fetched from the identity check's short-lived link, as base64. */
    private function imageAsBase64(string $url): ?string
    {
        try {
            $response = Http::timeout(30)->get($url);
        } catch (\Throwable) {
            return null;
        }
        $body = $response->body();
        if (! $response->successful() || $body === '' || strlen($body) > 8 * 1024 * 1024) {
            return null;
        }

        return base64_encode($body);
    }

    /**
     * The card holder details, from the customer's profile and their approved identity check.
     *
     * @return array<string, string>
     */
    public function profileFor(User $user, string $email, bool $testDocument = false): array
    {
        $kyc = KycSubmission::effectiveForUser((int) $user->id);
        if (! $kyc instanceof KycSubmission || ! KycSubmission::isApprovedStatus((string) $kyc->status)) {
            throw new RuntimeException('Verify your identity before ordering a card.');
        }

        $document = [];
        $sessionId = trim((string) $kyc->provider_session_id);
        if ($sessionId !== '') {
            try {
                $decision = $this->didit->retrieveSessionDecision($sessionId);
                $document = (array) (data_get($decision, 'id_verifications.0') ?? data_get($decision, 'id_verification') ?? []);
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
            'line1' => $address,
            'city' => trim((string) ($user->city ?: data_get($document, 'parsed_address.city', ''))),
            'state' => trim((string) ($user->state ?: data_get($document, 'parsed_address.region', '') ?: $user->city)),
            'zipCode' => trim((string) ($user->zip ?: data_get($document, 'parsed_address.postal_code', ''))),
            'country' => $this->country((string) $user->country_code),
        ];

        if ($testDocument) {
            $profile['idNumber'] = $profile['idNumber'] !== '' ? $profile['idNumber'] : 'SANDBOX'.str_pad((string) $user->id, 6, '0', STR_PAD_LEFT);
            $profile['idImage'] = $profile['idImage'] !== '' ? $profile['idImage'] : self::SANDBOX_ID_IMAGE;
            $profile['idType'] = $profile['idType'] !== '' ? $profile['idType'] : 'passport';
        }

        $missing = array_keys(array_filter($profile, fn (string $value): bool => $value === ''));
        if ($missing !== []) {
            $labels = [
                'phoneNumber' => 'phone number', 'dateOfBirth' => 'date of birth', 'idNumber' => 'ID number',
                'idImage' => 'ID photo', 'line1' => 'address', 'city' => 'city',
                'zipCode' => 'postcode', 'country' => 'country', 'firstName' => 'first name', 'lastName' => 'last name',
                'state' => 'state', 'idType' => 'ID type', 'customerEmail' => 'email',
            ];
            $names = implode(', ', array_map(fn (string $key): string => $labels[$key], $missing));

            throw new RuntimeException("Add your {$names} to your profile, then order the card again.");
        }

        return $profile;
    }

    private function mode(): string
    {
        return $this->cards->isSandbox() ? 'sandbox' : 'live';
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

    /** ZiiroPay's own reason, without our "ZiiroPay submit card KYC failed with HTTP 422:" plumbing. */
    private function reasonFrom(string $message): string
    {
        $message = trim((string) preg_replace('/^ZiiroPay .*?failed( with HTTP \d+)?:\s*/', '', $message));

        return $message !== '' ? $message : 'Try again in a moment.';
    }
}
