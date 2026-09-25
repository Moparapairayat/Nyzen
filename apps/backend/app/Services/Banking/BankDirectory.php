<?php

namespace App\Services\Banking;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

/**
 * Which bank a code belongs to. Only sources that are actually right are used: India's IFSC
 * registry, the published Canadian institution numbers and Australian BSB prefixes, and NyZen's
 * own bank catalog for SWIFT codes and IBANs. Anything else is "not known", never a guess.
 */
class BankDirectory
{
    /** Canadian institution numbers (Payments Canada). */
    private const CA_INSTITUTIONS = [
        '001' => 'Bank of Montreal',
        '002' => 'Scotiabank',
        '003' => 'Royal Bank of Canada',
        '004' => 'TD Canada Trust',
        '006' => 'National Bank of Canada',
        '010' => 'CIBC',
        '016' => 'HSBC Bank Canada',
        '030' => 'Canadian Western Bank',
        '039' => 'Laurentian Bank',
        '219' => 'ATB Financial',
        '614' => 'Tangerine',
        '815' => 'Desjardins',
        '828' => 'Central 1 Credit Union',
    ];

    /** The bank a BSB starts with (APCA). */
    private const AU_BSB_PREFIXES = [
        '01' => 'ANZ',
        '03' => 'Westpac',
        '73' => 'Westpac',
        '06' => 'Commonwealth Bank',
        '76' => 'Commonwealth Bank',
        '08' => 'NAB',
        '12' => 'Bank of Queensland',
        '30' => 'Bankwest',
        '48' => 'Suncorp',
        '63' => 'Bendigo Bank',
    ];

    /**
     * @param  list<array<string, mixed>>  $catalog  NyZen's bank catalog (name, code, swift_code, country_code).
     * @return array{name:string, branch:?string, source:string}|null
     */
    public function lookup(string $country, string $field, string $value, array $catalog = []): ?array
    {
        $country = strtoupper(trim($country));
        $value = strtoupper(preg_replace('/[\s-]/', '', $value) ?? '');
        if ($value === '') {
            return null;
        }

        return match ($field) {
            'ifsc' => $this->ifsc($value),
            'institution_number' => isset(self::CA_INSTITUTIONS[$value])
                ? ['name' => self::CA_INSTITUTIONS[$value], 'branch' => null, 'source' => 'payments_canada']
                : null,
            'bsb' => $this->bsb($value),
            'swift_code' => $this->fromCatalog($catalog, $country, swift: $value),
            'iban' => $this->iban($value, $catalog),
            default => null,
        };
    }

    /**
     * @return array{name:string, branch:?string, source:string}|null
     */
    private function ifsc(string $code): ?array
    {
        if (! preg_match('/^[A-Z]{4}0[A-Z0-9]{6}$/', $code)) {
            return null;
        }

        return Cache::remember('bank-directory:ifsc:'.$code, now()->addDays(30), function () use ($code): ?array {
            try {
                $response = Http::timeout(4)->acceptJson()->get('https://ifsc.razorpay.com/'.$code);
            } catch (\Throwable) {
                return null;
            }
            if (! $response->successful() || ! is_string($response->json('BANK'))) {
                return null;
            }

            return [
                'name' => (string) $response->json('BANK'),
                'branch' => is_string($response->json('BRANCH')) ? (string) $response->json('BRANCH') : null,
                'source' => 'rbi_ifsc',
            ];
        });
    }

    /**
     * @return array{name:string, branch:?string, source:string}|null
     */
    private function bsb(string $bsb): ?array
    {
        if (! preg_match('/^\d{6}$/', $bsb)) {
            return null;
        }
        $name = self::AU_BSB_PREFIXES[substr($bsb, 0, 2)] ?? null;

        return $name === null ? null : ['name' => $name, 'branch' => null, 'source' => 'apca_bsb'];
    }

    /**
     * @param  list<array<string, mixed>>  $catalog
     * @return array{name:string, branch:?string, source:string}|null
     */
    private function iban(string $iban, array $catalog): ?array
    {
        if (! preg_match('/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/', $iban) || ! $this->ibanChecksumOk($iban)) {
            return null;
        }

        // The bank identifier follows the check digits; its length varies by country, so match
        // the catalog codes it starts with.
        $bban = substr($iban, 4);

        return $this->fromCatalog($catalog, substr($iban, 0, 2), bankCodePrefixOf: $bban);
    }

    private function ibanChecksumOk(string $iban): bool
    {
        $rearranged = substr($iban, 4).substr($iban, 0, 4);
        $digits = preg_replace_callback('/[A-Z]/', fn (array $m) => (string) (ord($m[0]) - 55), $rearranged) ?? '';
        $remainder = 0;
        foreach (str_split($digits, 7) as $chunk) {
            $remainder = (int) ((string) $remainder.$chunk) % 97;
        }

        return $remainder === 1;
    }

    /**
     * @param  list<array<string, mixed>>  $catalog
     * @return array{name:string, branch:?string, source:string}|null
     */
    private function fromCatalog(array $catalog, string $country, ?string $swift = null, ?string $bankCodePrefixOf = null): ?array
    {
        foreach ($catalog as $bank) {
            if (strtoupper((string) ($bank['country_code'] ?? '')) !== $country) {
                continue;
            }
            $bankSwift = strtoupper((string) ($bank['swift_code'] ?? ''));
            $bankCode = strtoupper((string) ($bank['code'] ?? ''));

            $matches = ($swift !== null && $bankSwift !== '' && substr($swift, 0, 8) === substr($bankSwift, 0, 8))
                || ($bankCodePrefixOf !== null && strlen($bankCode) >= 3 && str_starts_with($bankCodePrefixOf, $bankCode));

            if ($matches) {
                return ['name' => (string) $bank['name'], 'branch' => null, 'source' => 'nyzen_catalog'];
            }
        }

        return null;
    }
}
