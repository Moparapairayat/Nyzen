<?php

namespace App\Services\Banking;

/**
 * Which bank a code belongs to. Bank transfers go to banks in Bangladesh only, and the one source
 * that is actually right for them is NyZen's own bank catalog, by SWIFT code. Anything else is
 * "not known", never a guess.
 */
class BankDirectory
{
    /**
     * @param  list<array<string, mixed>>  $catalog  NyZen's bank catalog (name, code, swift_code, country_code).
     * @return array{name:string, branch:?string, source:string}|null
     */
    public function lookup(string $country, string $field, string $value, array $catalog = []): ?array
    {
        $country = strtoupper(trim($country));
        $value = strtoupper(preg_replace('/[\s-]/', '', $value) ?? '');
        if ($country !== 'BD' || $field !== 'swift_code' || $value === '') {
            return null;
        }

        foreach ($catalog as $bank) {
            if (strtoupper((string) ($bank['country_code'] ?? '')) !== $country) {
                continue;
            }
            $bankSwift = strtoupper((string) ($bank['swift_code'] ?? ''));
            if ($bankSwift !== '' && substr($value, 0, 8) === substr($bankSwift, 0, 8)) {
                return ['name' => (string) $bank['name'], 'branch' => null, 'source' => 'nyzen_catalog'];
            }
        }

        return null;
    }
}
