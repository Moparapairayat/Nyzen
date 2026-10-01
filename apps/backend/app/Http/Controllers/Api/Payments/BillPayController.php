<?php

namespace App\Http\Controllers\Api\Payments;

use App\Http\Controllers\Api\Concerns\ListsPaymentHistory;
use App\Http\Controllers\Api\Concerns\PresentsTransactions;
use App\Http\Controllers\Controller;
use App\Models\BillPayment;
use App\Models\User;
use App\Services\BillPayCatalog;
use App\Services\SavedBillerService;
use App\Services\WalletFlowService;
use App\Support\TransactionPin;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/**
 * Paying bills: the billers, a quote, the payment, saved billers and history.
 */
class BillPayController extends Controller
{
    use ListsPaymentHistory;
    use PresentsTransactions;

    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly SavedBillerService $savedBillers,
        private readonly BillPayCatalog $catalog,
    ) {}

    public function billPayCatalog(Request $request): JsonResponse
    {
        $walletSummary = $this->walletFlow->summarizeWallets($request->user());
        $recentBills = BillPayment::query()
            ->with('transaction')
            ->where('user_id', $request->user()->id)
            ->latest('id')
            ->limit(20)
            ->get()
            ->map(fn (BillPayment $row): array => $this->serializeBillPayRecentRow($row))
            ->filter(fn (array $item): bool => ! empty($item['biller']) && ! empty($item['account_number']))
            ->unique(fn (array $item): string => strtolower($item['biller'].'|'.$item['account_number']))
            ->values()
            ->take(8)
            ->all();

        return response()->json([
            'categories' => array_values($this->catalog->billPayCategoryCatalog()),
            'billers' => $this->catalog->withBillerLogos($this->catalog->billPayBillerCatalog()),
            'recent_bills' => $recentBills,
            'saved_billers' => $this->savedBillers->listFor($request->user()),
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

    public function billPayPreview(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'category' => ['required', 'string', 'max:80'],
            'biller_id' => ['nullable', 'string', 'max:120'],
            'biller' => ['nullable', 'string', 'max:120'],
            'account_number' => ['required', 'string', 'max:120'],
            'amount' => ['required', 'numeric', 'min:1'],
            'billing_month' => ['nullable', 'string', 'max:40'],
            'customer_name' => ['nullable', 'string', 'max:120'],
            'currency' => ['nullable', 'string', 'between:3,4'],
        ]);

        $quote = $this->buildBillPayQuote($request->user(), $validated, true);

        return response()->json([
            'category' => $quote['category'],
            'biller' => $quote['biller'],
            'customer_reference' => $quote['customer_reference'],
            'source' => $quote['source'],
            'quote' => $quote['quote'],
        ]);
    }

    public function billPayCreate(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'category' => ['required', 'string', 'max:80'],
            'biller_id' => ['nullable', 'string', 'max:120'],
            'biller' => ['nullable', 'string', 'max:120'],
            'account_number' => ['required', 'string', 'max:120'],
            'amount' => ['required', 'numeric', 'min:1'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'billing_month' => ['nullable', 'string', 'max:40'],
            'customer_name' => ['nullable', 'string', 'max:120'],
            'note' => ['nullable', 'string', 'max:200'],
            'currency' => ['nullable', 'string', 'between:3,4'],
        ]);

        $user = $request->user();
        TransactionPin::verify($user, (string) $validated['pin']);
        $quote = $this->buildBillPayQuote($user, $validated, true);
        /** @var \App\Models\Wallet $wallet */
        $wallet = $quote['wallet_model'];
        $biller = $quote['biller'];
        $sourceCurrency = (string) ($quote['quote']['source_currency'] ?? $wallet->currency);
        $sourceAmount = round((float) ($quote['quote']['source_amount'] ?? 0), 2);
        $sourceFee = round((float) ($quote['quote']['source_fee'] ?? 0), 2);
        $totalDebit = round((float) ($quote['quote']['total_debit'] ?? 0), 2);
        $billAmount = round((float) ($quote['quote']['payout_amount'] ?? 0), 2);
        $timeline = [
            [
                'code' => 'submitted',
                'label' => 'Submitted',
                'description' => 'Your bill payment request was submitted successfully.',
                'at' => now()->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'bill_validation',
                'label' => 'Bill Validation',
                'description' => 'NyZen is validating the biller and customer reference.',
                'at' => null,
                'state' => 'active',
            ],
            [
                'code' => 'provider_processing',
                'label' => 'Provider Processing',
                'description' => 'The payment will be pushed to the selected Bangladesh biller.',
                'at' => null,
                'state' => 'todo',
            ],
            [
                'code' => 'completed',
                'label' => 'Completed',
                'description' => 'The biller confirms the bill as paid.',
                'at' => null,
                'state' => 'todo',
            ],
        ];
        $tx = $this->walletFlow->record(
            $user,
            $wallet,
            'bill_pay',
            'debit',
            $sourceAmount,
            $sourceFee,
            -$totalDebit,
            $validated['note'] ?? 'Bill payment submitted',
            [
                'category' => $validated['category'],
                'biller' => $biller['name'],
                'biller_id' => $biller['id'],
                'biller_code' => $biller['code'] ?? null,
                'account_number' => $validated['account_number'],
                'customer_name' => $validated['customer_name'] ?? null,
                'billing_month' => $validated['billing_month'] ?? null,
                'customer_reference_label' => $biller['account_label'] ?? 'Customer Number',
                'source_currency' => $sourceCurrency,
                'source_amount' => $sourceAmount,
                'source_fee' => $sourceFee,
                'source_total_debit' => $totalDebit,
                'payout_currency' => 'BDT',
                'payout_amount' => $billAmount,
                'recipient_gets' => $billAmount,
                'fx_rate' => (float) ($quote['quote']['fx_rate'] ?? 1),
                'fx_label' => (string) ($quote['quote']['fx_label'] ?? ''),
                'settlement_eta' => (string) ($quote['quote']['settlement_eta'] ?? 'Processing within 30 minutes'),
                'timeline' => $timeline,
                'counterparty' => [
                    'type' => 'BILLER',
                    'name' => $biller['name'],
                ],
            ],
            'processing',
        );
        $this->savedBillers->remember(
            $user,
            (string) ($biller['category'] ?? $validated['category']),
            $biller,
            (string) $validated['account_number'],
            $validated['customer_name'] ?? null,
            $billAmount,
        );
        $billPayment = BillPayment::query()
            ->with('transaction')
            ->where('transaction_id', $tx->id)
            ->first();
        $displayBalance = (float) $this->walletFlow->displayBalance($wallet->fresh(), $sourceCurrency);

        return response()->json([
            'wallet' => [
                'bill_payment' => $billPayment instanceof BillPayment
                    ? $this->serializeBillPayRecord($billPayment)
                    : [
                        'bill_payment_id' => 'bill-'.$tx->id,
                        'amount' => $billAmount,
                        'bill_amount' => $billAmount,
                        'bill_currency' => 'BDT',
                        'wallet_debit_amount' => $totalDebit,
                        'wallet_debit_currency' => $sourceCurrency,
                        'fee' => $sourceFee,
                        'net_amount' => $billAmount,
                        'status' => 'PROCESSING',
                        'status_text' => 'Processing',
                        'created_at' => optional($tx->created_at)?->toIso8601String(),
                        'account_number' => $validated['account_number'],
                        'biller' => $biller['name'],
                        'category' => $validated['category'],
                        'timeline' => $timeline,
                    ],
                'transaction' => $this->serializeTransaction($tx),
                'new_balance' => $displayBalance,
            ],
            'preview' => $quote['quote'],
            'receipt' => [
                'verification_hash' => hash('sha256', $tx->tx_ref),
                'generated_at' => now()->toIso8601String(),
            ],
        ]);
    }

    public function billPaySavedDelete(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:100'],
            'ids.*' => ['integer'],
        ]);

        $user = $request->user();
        $deleted = $this->savedBillers->delete($user, array_map('intval', $validated['ids']));

        return response()->json([
            'deleted' => $deleted,
            'saved_billers' => $this->savedBillers->listFor($user),
        ]);
    }

    public function billPayHistory(Request $request): JsonResponse
    {
        return $this->historyByType($request, 'bill_pay', 'utility_bills');
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    private function buildBillPayQuote(User $user, array $payload, bool $assertBalance = false): array
    {
        $category = $this->catalog->resolveBillPayCategory((string) ($payload['category'] ?? ''));
        $biller = $this->catalog->resolveBillPayBiller($payload, $category);
        $payoutCurrency = 'BDT';
        $payoutAmount = round((float) ($payload['amount'] ?? 0), 2);
        $sourceCurrency = $this->walletFlow->resolveCurrency(
            $user,
            isset($payload['currency']) ? (string) $payload['currency'] : null,
        );
        $wallet = $this->walletFlow->walletFor($user, $sourceCurrency);
        $minAmount = round((float) ($biller['min_amount'] ?? 1), 2);
        $maxAmount = round((float) ($biller['max_amount'] ?? 50000), 2);

        if ($payoutAmount < $minAmount || $payoutAmount > $maxAmount) {
            throw ValidationException::withMessages([
                'amount' => [
                    "Bill amount must be between {$minAmount} and {$maxAmount} {$payoutCurrency}.",
                ],
            ]);
        }

        $feeBdt = round((float) ($biller['fee_bdt'] ?? 0), 2);
        $sourceAmount = round(
            $this->walletFlow->convertAmount($payoutAmount, $payoutCurrency, $sourceCurrency),
            2,
        );
        $sourceFee = round(
            $this->walletFlow->convertAmount($feeBdt, $payoutCurrency, $sourceCurrency),
            2,
        );
        $totalDebit = round($sourceAmount + $sourceFee, 2);
        $availableBalance = round($this->walletFlow->displayBalance($wallet, $sourceCurrency), 2);
        $canPay = $availableBalance + 0.00001 >= $totalDebit;

        if ($assertBalance && ! $canPay) {
            throw ValidationException::withMessages([
                'amount' => [
                    sprintf(
                        'Insufficient balance. You need %.2f %s to pay this bill. Available balance: %.2f %s.',
                        $totalDebit,
                        $sourceCurrency,
                        $availableBalance,
                        $sourceCurrency,
                    ),
                ],
            ]);
        }

        $fxRate = $sourceCurrency === $payoutCurrency
            ? 1.0
            : round($this->walletFlow->convertAmount(1, $sourceCurrency, $payoutCurrency), 4);
        $fxLabel = $sourceCurrency === $payoutCurrency
            ? 'Paid directly from your BDT wallet balance.'
            : sprintf('1 %s = %s %s', $sourceCurrency, number_format($fxRate, 2, '.', ''), $payoutCurrency);

        return [
            'wallet_model' => $wallet,
            'category' => $category,
            'biller' => $biller,
            'customer_reference' => [
                'label' => (string) ($biller['account_label'] ?? 'Customer Number'),
                'value' => trim((string) ($payload['account_number'] ?? '')),
                'placeholder' => (string) ($biller['account_placeholder'] ?? ''),
                'hint' => (string) ($biller['field_hint'] ?? ''),
            ],
            'source' => [
                'wallet' => [
                    'currency' => $sourceCurrency,
                    'available_balance' => $availableBalance,
                    'ledger_balance' => $availableBalance,
                    'display_balance' => $availableBalance,
                ],
                'country_code' => 'BD',
                'country_name' => 'Bangladesh',
                'payout_currency' => $payoutCurrency,
            ],
            'quote' => [
                'can_pay' => $canPay,
                'available_balance' => $availableBalance,
                'source_currency' => $sourceCurrency,
                'source_amount' => $sourceAmount,
                'source_fee' => $sourceFee,
                'total_debit' => $totalDebit,
                'payout_currency' => $payoutCurrency,
                'payout_amount' => $payoutAmount,
                'recipient_gets' => $payoutAmount,
                'service_fee_bdt' => $feeBdt,
                'fx_rate' => $fxRate,
                'fx_label' => $fxLabel,
                'settlement_eta' => (string) ($biller['settlement_eta'] ?? 'Processing within 30 minutes'),
                'channel' => 'manual_bangladesh_biller',
                'country_code' => 'BD',
            ],
        ];
    }
}
