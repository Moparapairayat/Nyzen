<?php

namespace App\Http\Controllers\Api\Services;

use App\Http\Controllers\Api\Concerns\ListsServiceHistory;
use App\Http\Controllers\Api\Concerns\PresentsServiceTransactions;
use App\Http\Controllers\Controller;
use App\Models\EducationFeePayment;
use App\Models\User;
use App\Services\ServiceCatalog;
use App\Services\WalletFlowService;
use App\Support\TransactionPin;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/**
 * Paying school and university fees: institutions, a quote, the payment and history.
 */
class EducationFeeController extends Controller
{
    use ListsServiceHistory;
    use PresentsServiceTransactions;

    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly ServiceCatalog $catalog,
    ) {}

    public function educationCreate(): JsonResponse
    {
        $walletSummary = $this->walletFlow->summarizeWallets(request()->user());
        $catalog = array_values($this->catalog->educationInstitutionCatalog());
        $recentPayments = EducationFeePayment::query()
            ->with('transaction')
            ->where('user_id', request()->user()->id)
            ->latest('id')
            ->limit(20)
            ->get()
            ->map(fn (EducationFeePayment $row): array => $this->serializeEducationFeePaymentRecord($row))
            ->filter(fn (array $item): bool => ! empty($item['institution']) && ! empty($item['student_id']))
            ->unique(fn (array $item): string => strtolower(($item['institution'] ?? '').'|'.($item['student_id'] ?? '').'|'.($item['fee_type'] ?? '')))
            ->values()
            ->take(8)
            ->all();

        return response()->json([
            'institutions' => $catalog,
            'recent_payments' => $recentPayments,
            'payout_currency' => 'BDT',
            'source' => [
                'wallet' => $walletSummary['wallet'],
                'wallets' => $walletSummary['wallets'],
                'supported_currencies' => $walletSummary['supported_currencies'],
                'active_currency' => $walletSummary['active_currency'],
            ],
            'wallets' => $walletSummary['wallets'],
            'supported_currencies' => $walletSummary['supported_currencies'],
            'active_currency' => $walletSummary['active_currency'],
        ]);
    }

    public function educationPreview(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'institution_id' => ['nullable', 'string', 'max:120'],
            'institution_name' => ['nullable', 'string', 'max:160'],
            'fee_type' => ['required', 'string', 'max:80'],
            'student_id' => ['required', 'string', 'max:120'],
            'student_name' => ['nullable', 'string', 'max:120'],
            'program' => ['nullable', 'string', 'max:120'],
            'academic_session' => ['nullable', 'string', 'max:80'],
            'amount' => ['required', 'numeric', 'min:1'],
            'currency' => ['nullable', 'string', 'between:3,4'],
        ]);

        $quote = $this->buildEducationQuote($request->user(), $validated, true);

        return response()->json([
            'institution' => $quote['institution'],
            'student' => $quote['student'],
            'quote' => $quote['quote'],
        ]);
    }

    public function educationStore(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'institution_id' => ['nullable', 'string', 'max:120'],
            'institution_name' => ['nullable', 'string', 'max:160'],
            'fee_type' => ['required', 'string', 'max:80'],
            'student_id' => ['required', 'string', 'max:120'],
            'student_name' => ['nullable', 'string', 'max:120'],
            'program' => ['nullable', 'string', 'max:120'],
            'academic_session' => ['nullable', 'string', 'max:80'],
            'amount' => ['required', 'numeric', 'min:1'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'note' => ['nullable', 'string', 'max:200'],
            'currency' => ['nullable', 'string', 'between:3,4'],
        ]);

        $user = $request->user();
        TransactionPin::verify($user, (string) $validated['pin']);
        $quote = $this->buildEducationQuote($user, $validated, true);
        $wallet = $quote['wallet_model'];
        $institution = $quote['institution'];
        $sourceCurrency = (string) ($quote['quote']['source_currency'] ?? $wallet->currency);
        $sourceAmount = round((float) ($quote['quote']['source_amount'] ?? 0), 2);
        $sourceFee = round((float) ($quote['quote']['source_fee'] ?? 0), 2);
        $totalDebit = round((float) ($quote['quote']['total_debit'] ?? 0), 2);
        $educationAmount = round((float) ($quote['quote']['payout_amount'] ?? 0), 2);
        $timeline = [
            [
                'code' => 'submitted',
                'label' => 'Submitted',
                'description' => 'Your education fee request was submitted successfully.',
                'at' => now()->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'student_validation',
                'label' => 'Student Validation',
                'description' => 'NyZen is validating the student reference and institution details.',
                'at' => null,
                'state' => 'active',
            ],
            [
                'code' => 'finance_processing',
                'label' => 'Finance Processing',
                'description' => 'The institution finance desk will receive the payment request for manual processing.',
                'at' => null,
                'state' => 'todo',
            ],
            [
                'code' => 'completed',
                'label' => 'Completed',
                'description' => 'The institution confirms the education fee as settled.',
                'at' => null,
                'state' => 'todo',
            ],
        ];

        $tx = $this->walletFlow->record(
            $user,
            $wallet,
            'education_fee',
            'debit',
            $sourceAmount,
            $sourceFee,
            -$totalDebit,
            $validated['note'] ?? 'Education fee submitted',
            [
                'institution' => $institution['name'],
                'institution_id' => $institution['id'],
                'institution_code' => $institution['code'] ?? null,
                'institution_location' => $institution['location'] ?? null,
                'fee_type' => $validated['fee_type'],
                'student_id' => $validated['student_id'],
                'student_name' => $validated['student_name'] ?? null,
                'program' => $validated['program'] ?? null,
                'academic_session' => $validated['academic_session'] ?? null,
                'student_reference_label' => $institution['account_label'] ?? 'Student ID',
                'source_currency' => $sourceCurrency,
                'source_amount' => $sourceAmount,
                'source_fee' => $sourceFee,
                'source_total_debit' => $totalDebit,
                'payout_currency' => 'BDT',
                'payout_amount' => $educationAmount,
                'recipient_gets' => $educationAmount,
                'fx_rate' => (float) ($quote['quote']['fx_rate'] ?? 1),
                'fx_label' => (string) ($quote['quote']['fx_label'] ?? ''),
                'settlement_eta' => (string) ($quote['quote']['settlement_eta'] ?? 'Processing within 2 hours'),
                'timeline' => $timeline,
                'counterparty' => [
                    'type' => 'EDUCATION',
                    'name' => $institution['name'],
                ],
                'note' => $validated['note'] ?? null,
            ],
            'processing',
        );
        $educationPayment = EducationFeePayment::query()
            ->with('transaction')
            ->where('transaction_id', $tx->id)
            ->first();
        $displayBalance = (float) $this->walletFlow->displayBalance($wallet->fresh(), $sourceCurrency);

        return response()->json([
            'education_fee' => $educationPayment instanceof EducationFeePayment
                ? $this->serializeEducationFeePaymentRecord($educationPayment)
                : [
                    'education_fee_id' => 'education-'.$tx->id,
                    'amount' => $educationAmount,
                    'fee_amount' => $educationAmount,
                    'fee_currency' => 'BDT',
                    'wallet_debit_amount' => $totalDebit,
                    'wallet_debit_currency' => $sourceCurrency,
                    'charge' => $sourceFee,
                    'status' => 'PROCESSING',
                    'status_text' => 'Processing',
                    'created_at' => optional($tx->created_at)?->toIso8601String(),
                    'institution' => $institution['name'],
                    'student_id' => $validated['student_id'],
                    'fee_type' => $validated['fee_type'],
                    'timeline' => $timeline,
                ],
            'transaction' => $this->serializeTransaction($tx),
            'new_balance' => $displayBalance,
            'preview' => $quote['quote'],
            'receipt' => [
                'verification_hash' => hash('sha256', $tx->tx_ref),
                'generated_at' => now()->toIso8601String(),
            ],
        ]);
    }

    public function educationHistory(Request $request): JsonResponse
    {
        return $this->historyByType($request, 'education_fee', 'education_fees');
    }

    public function educationDetails(Request $request, string $id): JsonResponse
    {
        return $this->detailsByType($request, 'education_fee', $id, 'education_fee');
    }

    /**
     * @param  array<string, mixed>  $validated
     * @return array<string, mixed>
     */
    private function buildEducationQuote(User $user, array $validated, bool $enforceBalance = true): array
    {
        $institutions = $this->catalog->educationInstitutionCatalog();
        $institutionId = strtolower(trim((string) ($validated['institution_id'] ?? '')));
        $institutionName = trim((string) ($validated['institution_name'] ?? ''));

        $institution = $institutionId !== '' && isset($institutions[$institutionId])
            ? $institutions[$institutionId]
            : collect($institutions)->first(function (array $row) use ($institutionName): bool {
                return strtolower(trim((string) $row['name'])) === strtolower($institutionName);
            });

        if (! is_array($institution)) {
            throw ValidationException::withMessages([
                'institution' => ['Select a valid Bangladesh institution.'],
            ]);
        }

        $feeType = trim((string) ($validated['fee_type'] ?? ''));
        $allowedFeeTypes = array_map('strtolower', array_map('trim', (array) ($institution['fee_types'] ?? [])));
        if ($feeType === '' || ($allowedFeeTypes !== [] && ! in_array(strtolower($feeType), $allowedFeeTypes, true))) {
            throw ValidationException::withMessages([
                'fee_type' => ['Select a valid education fee type.'],
            ]);
        }

        $walletCurrency = $this->walletFlow->resolveCurrency($user, isset($validated['currency']) ? (string) $validated['currency'] : null);
        $wallet = $this->walletFlow->walletFor($user, $walletCurrency);
        $payoutAmount = round((float) ($validated['amount'] ?? 0), 2);
        $minAmount = round((float) ($institution['min_amount'] ?? 0), 2);
        $maxAmount = round((float) ($institution['max_amount'] ?? 0), 2);
        if ($payoutAmount <= 0 || $payoutAmount < $minAmount) {
            throw ValidationException::withMessages([
                'amount' => ['Minimum education fee amount is '.number_format($minAmount, 2).' BDT.'],
            ]);
        }
        if ($maxAmount > 0 && $payoutAmount > $maxAmount) {
            throw ValidationException::withMessages([
                'amount' => ['Maximum education fee amount is '.number_format($maxAmount, 2).' BDT.'],
            ]);
        }

        $sourceAmount = round($this->walletFlow->convertAmount($payoutAmount, 'BDT', $walletCurrency), 2);
        $sourceFee = round($this->walletFlow->convertAmount((float) ($institution['fee_bdt'] ?? 0), 'BDT', $walletCurrency), 2);
        $totalDebit = round($sourceAmount + $sourceFee, 2);
        $availableBalance = round((float) $this->walletFlow->displayBalance($wallet, $walletCurrency), 2);
        if ($enforceBalance && $availableBalance + 0.00001 < $totalDebit) {
            throw ValidationException::withMessages([
                'amount' => [
                    sprintf(
                        'Insufficient balance. You need %.2f %s to cover this education payment. Your available balance is %.2f %s.',
                        $totalDebit,
                        $walletCurrency,
                        $availableBalance,
                        $walletCurrency,
                    ),
                ],
            ]);
        }

        $fxRate = round($this->walletFlow->convertAmount(1, $walletCurrency, 'BDT'), 6);

        return [
            'institution' => $institution,
            'student' => [
                'reference_label' => $institution['account_label'] ?? 'Student ID',
                'student_id' => trim((string) ($validated['student_id'] ?? '')),
                'student_name' => trim((string) ($validated['student_name'] ?? '')) ?: null,
                'program' => trim((string) ($validated['program'] ?? '')) ?: null,
                'academic_session' => trim((string) ($validated['academic_session'] ?? '')) ?: null,
                'fee_type' => $feeType,
            ],
            'wallet_model' => $wallet,
            'quote' => [
                'payout_currency' => 'BDT',
                'payout_amount' => $payoutAmount,
                'recipient_gets' => $payoutAmount,
                'source_currency' => $walletCurrency,
                'source_amount' => $sourceAmount,
                'source_fee' => $sourceFee,
                'total_debit' => $totalDebit,
                'available_balance' => $availableBalance,
                'post_transfer_balance' => round($availableBalance - $totalDebit, 2),
                'fx_rate' => $fxRate,
                'fx_label' => sprintf('1 %s = %.2f BDT', $walletCurrency, $fxRate),
                'settlement_eta' => (string) ($institution['settlement_eta'] ?? 'Processing within 2 hours'),
            ],
        ];
    }
}
