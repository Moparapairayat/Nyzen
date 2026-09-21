<?php

namespace App\Services;

use Illuminate\Support\Facades\Crypt;

class PiiProtectionService
{
    public function phoneHash(mixed $value): ?string
    {
        return $this->hash($this->normalizePhone($value));
    }

    public function identifierHash(mixed $value): ?string
    {
        return $this->hash($this->normalizeText($value));
    }

    public function emailHash(mixed $value): ?string
    {
        return $this->hash($this->normalizeEmail($value));
    }

    public function normalizePhoneValue(mixed $value): ?string
    {
        return $this->normalizePhone($value);
    }

    public function normalizeIdentifierValue(mixed $value): ?string
    {
        return $this->normalizeText($value);
    }

    public function normalizeEmailValue(mixed $value): ?string
    {
        return $this->normalizeEmail($value);
    }

    /**
     * @return array<string, string|null>
     */
    public function phone(string $column, mixed $value): array
    {
        $normalized = $this->normalizePhone($value);

        return [
            "{$column}_encrypted" => $this->encrypt($normalized),
            "{$column}_hash" => $this->hash($normalized),
            "{$column}_last4" => $this->lastFour($normalized),
        ];
    }

    /**
     * @return array<string, string|null>
     */
    public function identifier(string $column, mixed $value): array
    {
        $normalized = $this->normalizeText($value);

        return [
            "{$column}_encrypted" => $this->encrypt($normalized),
            "{$column}_hash" => $this->hash($normalized),
            "{$column}_last4" => $this->lastFour($normalized),
        ];
    }

    /**
     * @return array<string, string|null>
     */
    public function email(string $column, mixed $value): array
    {
        $normalized = $this->normalizeEmail($value);

        return [
            "{$column}_encrypted" => $this->encrypt($normalized),
            "{$column}_hash" => $this->hash($normalized),
            "{$column}_masked" => $this->maskEmail($normalized),
        ];
    }

    /**
     * Reads back a value stored by identifier(), phone() or email(); null if it can't be.
     */
    public function reveal(?string $encrypted): ?string
    {
        if ($encrypted === null || $encrypted === '') {
            return null;
        }

        try {
            return Crypt::decryptString($encrypted);
        } catch (\Throwable) {
            return null;
        }
    }

    private function normalizePhone(mixed $value): ?string
    {
        $text = preg_replace('/\s+/', '', trim((string) $value));

        return $text === '' ? null : $text;
    }

    private function normalizeEmail(mixed $value): ?string
    {
        $text = strtolower(trim((string) $value));

        return $text === '' ? null : $text;
    }

    private function normalizeText(mixed $value): ?string
    {
        $text = trim((string) $value);

        return $text === '' ? null : $text;
    }

    private function encrypt(?string $value): ?string
    {
        if ($value === null) {
            return null;
        }

        return Crypt::encryptString($value);
    }

    private function hash(?string $value): ?string
    {
        if ($value === null) {
            return null;
        }

        return hash('sha256', $value);
    }

    private function lastFour(?string $value): ?string
    {
        if ($value === null) {
            return null;
        }

        return substr($value, -4);
    }

    private function maskEmail(?string $value): ?string
    {
        if ($value === null || ! str_contains($value, '@')) {
            return null;
        }

        [$local, $domain] = explode('@', $value, 2);
        $visible = substr($local, 0, min(2, strlen($local)));
        $maskedLocal = $visible.str_repeat('*', max(strlen($local) - strlen($visible), 0));

        return $maskedLocal.'@'.$domain;
    }
}
