<?php

namespace App\Support\Encryption;

use Illuminate\Contracts\Database\Eloquent\CastsAttributes;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Crypt;
use Throwable;

/** Encrypts provider secrets while tolerating legacy plaintext values during migration. */
class EncryptedProviderSecret implements CastsAttributes
{
    public function get(Model $model, string $key, mixed $value, array $attributes): mixed
    {
        if ($value === null || $value === '') {
            return $value;
        }

        try {
            return Crypt::decryptString((string) $value);
        } catch (Throwable) {
            return $value;
        }
    }

    public function set(Model $model, string $key, mixed $value, array $attributes): mixed
    {
        if ($value === null || trim((string) $value) === '') {
            return null;
        }

        try {
            Crypt::decryptString((string) $value);

            return $value;
        } catch (Throwable) {
            return Crypt::encryptString((string) $value);
        }
    }
}
