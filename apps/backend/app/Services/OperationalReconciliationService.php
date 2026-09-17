<?php

namespace App\Services;

use App\Models\AirtimeTopup;
use App\Models\BillPayment;
use App\Models\DonationPayment;
use App\Models\EducationFeePayment;
use App\Models\GiftCardOrder;
use App\Models\Loan;
use App\Models\LoanRepayment;
use App\Models\MfsTransfer;
use App\Models\MicrofinancePayment;
use App\Models\ReconciliationIssue;
use App\Models\Transaction;
use Illuminate\Database\Eloquent\Model;

class OperationalReconciliationService
{
    public function reconcile(int $limit = 500): array
    {
        $stats = [
            'checked' => 0,
            'issues_opened' => 0,
            'issues_updated' => 0,
            'issues_resolved' => 0,
        ];

        foreach ($this->mappings() as $domain => $config) {
            $rows = $config['model']::query()
                ->latest('id')
                ->limit($limit)
                ->get();

            foreach ($rows as $row) {
                $stats['checked']++;
                $issueKeys = [];
                $tx = $row->transaction_id ? Transaction::query()->find($row->transaction_id) : null;

                if (! $tx) {
                    [$opened, $updated] = $this->recordIssue(
                        $domain,
                        $row,
                        'missing_transaction',
                        'high',
                        'Operational record is missing its ledger transaction.',
                    );
                    $stats['issues_opened'] += $opened;
                    $stats['issues_updated'] += $updated;
                    $issueKeys[] = $this->issueKey($domain, $row, 'missing_transaction');
                    $this->finalizeRecordIssues($domain, $row, $issueKeys, $stats);

                    continue;
                }

                $this->checkEquality($domain, $row, $tx, 'type_mismatch', $tx->type !== $config['transaction_type'], 'Transaction type does not match the operational table.', $issueKeys, $stats);
                $this->checkEquality($domain, $row, $tx, 'reference_mismatch', (string) $row->reference !== (string) $tx->tx_ref, 'Operational reference does not match ledger reference.', $issueKeys, $stats);
                $this->checkEquality($domain, $row, $tx, 'user_mismatch', (int) $row->user_id !== (int) $tx->user_id, 'Operational user does not match ledger user.', $issueKeys, $stats);

                if (($config['compare_status'] ?? true) === true) {
                    $this->checkEquality(
                        $domain,
                        $row,
                        $tx,
                        'status_mismatch',
                        $this->normalizeStatus((string) $row->status) !== $this->normalizeStatus((string) $tx->status),
                        'Operational status does not match ledger status.',
                        $issueKeys,
                        $stats,
                    );
                }

                if (($config['require_provider_reference'] ?? false) === true
                    && $this->normalizeStatus((string) $row->status) === 'success'
                    && blank($row->provider_reference)) {
                    [$opened, $updated] = $this->recordIssue(
                        $domain,
                        $row,
                        'missing_provider_reference',
                        'medium',
                        'Successful operational record is missing a provider reference.',
                        $tx,
                    );
                    $stats['issues_opened'] += $opened;
                    $stats['issues_updated'] += $updated;
                    $issueKeys[] = $this->issueKey($domain, $row, 'missing_provider_reference');
                }

                $this->finalizeRecordIssues($domain, $row, $issueKeys, $stats);
            }
        }

        return $stats;
    }

    private function finalizeRecordIssues(string $domain, Model $row, array $issueKeys, array &$stats): void
    {
        $resolved = ReconciliationIssue::query()
            ->where('domain_type', $domain)
            ->where('operational_id', (string) $row->getKey())
            ->whereNull('resolved_at')
            ->when($issueKeys !== [], fn ($query) => $query->whereNotIn('issue_key', $issueKeys))
            ->update([
                'resolved_at' => now(),
                'resolution_note' => 'Resolved automatically by reconciliation scan.',
            ]);

        $stats['issues_resolved'] += $resolved;
    }

    private function checkEquality(
        string $domain,
        Model $row,
        Transaction $tx,
        string $code,
        bool $condition,
        string $message,
        array &$issueKeys,
        array &$stats,
    ): void {
        if (! $condition) {
            return;
        }

        [$opened, $updated] = $this->recordIssue($domain, $row, $code, 'medium', $message, $tx);
        $stats['issues_opened'] += $opened;
        $stats['issues_updated'] += $updated;
        $issueKeys[] = $this->issueKey($domain, $row, $code);
    }

    private function recordIssue(
        string $domain,
        Model $row,
        string $code,
        string $severity,
        string $message,
        ?Transaction $transaction = null,
    ): array {
        $issue = ReconciliationIssue::query()->firstOrNew([
            'issue_key' => $this->issueKey($domain, $row, $code),
        ]);

        $isNew = ! $issue->exists;

        $issue->fill([
            'domain_type' => $domain,
            'issue_code' => $code,
            'severity' => $severity,
            'user_id' => $row->user_id ?? $transaction?->user_id,
            'transaction_id' => $transaction?->id ?? $row->transaction_id,
            'operational_id' => (string) $row->getKey(),
            'reference' => $row->reference ?? $transaction?->tx_ref,
            'message' => $message,
            'payload' => [
                'operational_status' => $row->status ?? null,
                'transaction_status' => $transaction?->status,
                'transaction_type' => $transaction?->type,
                'transaction_reference' => $transaction?->tx_ref,
            ],
            'first_seen_at' => $issue->first_seen_at ?? now(),
            'last_seen_at' => now(),
            'resolved_at' => null,
            'resolution_note' => null,
        ]);

        $issue->save();

        return [$isNew ? 1 : 0, $isNew ? 0 : 1];
    }

    private function issueKey(string $domain, Model $row, string $code): string
    {
        return sha1(sprintf('%s|%s|%s', $domain, (string) $row->getKey(), $code));
    }

    private function normalizeStatus(string $status): string
    {
        $normalized = strtolower(trim($status));

        return match ($normalized) {
            'successful', 'completed', 'delivered', 'collected', 'paid', 'issued', 'redeemed', 'matured', 'closed' => 'success',
            'pending_review', 'processing', 'partner_processing', 'ready_for_delivery', 'submitted' => 'processing',
            'failed', 'rejected', 'returned', 'reversed', 'cancelled' => 'failed',
            default => $normalized,
        };
    }

    /**
     * @return array<string, array{model: class-string<Model>, transaction_type: string, compare_status?: bool, require_provider_reference?: bool}>
     */
    private function mappings(): array
    {
        return [
            'loan' => [
                'model' => Loan::class,
                'transaction_type' => 'loan',
                'compare_status' => false,
            ],
            'loan_repayment' => [
                'model' => LoanRepayment::class,
                'transaction_type' => 'loan_repayment',
            ],
            'mfs' => [
                'model' => MfsTransfer::class,
                'transaction_type' => 'mfs',
            ],
            'bill_pay' => [
                'model' => BillPayment::class,
                'transaction_type' => 'bill_pay',
            ],
            'gift_card' => [
                'model' => GiftCardOrder::class,
                'transaction_type' => 'gift_card',
                'require_provider_reference' => true,
            ],
            'airtime' => [
                'model' => AirtimeTopup::class,
                'transaction_type' => 'airtime',
                'require_provider_reference' => true,
            ],
            'education_fee' => [
                'model' => EducationFeePayment::class,
                'transaction_type' => 'education_fee',
            ],
            'microfinance' => [
                'model' => MicrofinancePayment::class,
                'transaction_type' => 'microfinance',
            ],
            'donation' => [
                'model' => DonationPayment::class,
                'transaction_type' => 'donation',
            ],
        ];
    }
}
