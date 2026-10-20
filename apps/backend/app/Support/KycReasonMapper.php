<?php

namespace App\Support;

class KycReasonMapper
{
    /**
     * @return array{
     *   code:string,
     *   en:string,
     *   tips:list<string>
     * }
     */
    public static function map(?string $providerReason, ?string $providerDecision, ?string $providerStatus): array
    {
        $raw = strtolower(trim((string) $providerReason.' '.(string) $providerDecision.' '.(string) $providerStatus));
        $map = (array) config('kyc.reason_map', []);

        $code = match (true) {
            str_contains($raw, 'blur') || str_contains($raw, 'unclear') => 'document_blurry',
            str_contains($raw, 'expire') => 'document_expired',
            str_contains($raw, 'mismatch') || str_contains($raw, 'face') => 'face_mismatch',
            str_contains($raw, 'country') && str_contains($raw, 'support') => 'unsupported_country',
            default => 'generic_rejected',
        };

        $bucket = (array) ($map[$code] ?? $map['generic_rejected'] ?? []);
        $en = trim((string) ($bucket['en'] ?? 'Verification did not pass. Please resubmit.'));

        $tipsRaw = $bucket['tips'] ?? [];
        $tips = [];
        if (is_array($tipsRaw)) {
            foreach ($tipsRaw as $item) {
                $tip = trim((string) $item);
                if ($tip !== '') {
                    $tips[] = $tip;
                }
            }
        }

        return [
            'code' => $code,
            'en' => $en,
            'tips' => $tips,
        ];
    }
}
