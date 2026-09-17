<?php

namespace App\Console\Commands;

use App\Models\Transaction;
use App\Services\PiiProtectionService;
use Illuminate\Console\Command;

class BackfillBankTransferMetaPiiCommand extends Command
{
    protected $signature = 'transactions:backfill-bank-transfer-meta-pii {--chunk=250 : Max rows per chunk}';

    protected $description = 'Backfill masked/hash PII metadata for bank transfer ledger rows.';

    public function handle(PiiProtectionService $pii): int
    {
        $chunk = max((int) $this->option('chunk'), 1);
        $updated = 0;

        Transaction::query()
            ->where('type', 'bank_transfer')
            ->orderBy('id')
            ->chunk($chunk, function ($rows) use ($pii, &$updated): void {
                foreach ($rows as $tx) {
                    $meta = is_array($tx->meta) ? $tx->meta : [];
                    $accountNumber = trim((string) ($meta['account_number'] ?? ''));
                    if ($accountNumber === '') {
                        continue;
                    }

                    $hash = $pii->identifierHash($accountNumber);
                    $last4 = substr($accountNumber, -4) ?: null;
                    $masked = trim((string) ($meta['masked_account_number'] ?? ''));
                    if ($masked === '') {
                        $masked = '**** '.$last4;
                    }

                    $counterparty = is_array($meta['counterparty'] ?? null) ? $meta['counterparty'] : [];
                    $counterparty['account_number'] = $masked;
                    $counterparty['account_number_last4'] = $last4;

                    $meta['masked_account_number'] = $masked;
                    $meta['account_number_hash'] = $hash;
                    $meta['account_number_last4'] = $last4;
                    $meta['counterparty'] = $counterparty;

                    $tx->forceFill(['meta' => $meta])->save();
                    $updated++;
                }
            });

        $this->info(sprintf('Bank transfer meta PII backfill completed. updated=%d', $updated));

        return self::SUCCESS;
    }
}
