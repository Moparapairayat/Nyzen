<?php

namespace App\Http\Controllers\Api\Payments;

use App\Http\Controllers\Api\Concerns\PresentsTransactions;
use App\Http\Controllers\Controller;
use App\Models\RequestMoney;
use App\Models\User;
use App\Services\UserNotificationService;
use App\Services\WalletFlowService;
use App\Support\TransactionPin;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Asking another NyZen user for money, and paying or declining what others ask.
 */
class RequestMoneyController extends Controller
{
    use PresentsTransactions;

    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly UserNotificationService $notifications,
    ) {}

    public function requestMoneyCreate(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'recipient' => ['required', 'string', 'max:190'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'note' => ['nullable', 'string', 'max:200'],
            'expiry_minutes' => ['nullable', 'integer', 'min:1', 'max:10080'],
            'currency' => ['nullable', 'string', 'between:3,4'],
        ]);

        $requester = $request->user();
        $recipient = $this->resolveRecipient((string) $validated['recipient']);
        if (! $recipient instanceof User) {
            throw ValidationException::withMessages([
                'recipient' => ['Recipient not found.'],
            ]);
        }
        if ($recipient->id === $requester->id) {
            throw ValidationException::withMessages([
                'recipient' => ['You cannot request money from your own account.'],
            ]);
        }
        if (strtolower(trim((string) $recipient->account_status)) !== 'active') {
            throw ValidationException::withMessages([
                'recipient' => ['Recipient account is not available for payments.'],
            ]);
        }

        $currency = $this->walletFlow->resolveCurrency(
            $requester,
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        );
        $expiryMinutes = (int) ($validated['expiry_minutes'] ?? 1440);
        $requestMoney = RequestMoney::create([
            'reference' => $this->walletFlow->makeRef('REQ'),
            'requester_id' => $requester->id,
            'recipient_user_id' => $recipient->id,
            'recipient_identifier' => trim((string) $validated['recipient']),
            'amount' => round((float) $validated['amount'], 2),
            'currency' => $currency,
            'status' => 'PENDING',
            'note' => $validated['note'] ?? null,
            'meta' => [
                'created_via' => 'user_app',
                'expiry_minutes' => $expiryMinutes,
                'requester' => $this->serializeRequestMoneyParty($requester),
                'recipient' => $this->serializeRequestMoneyParty($recipient),
            ],
            'expires_at' => now()->addMinutes($expiryMinutes),
        ]);
        $requestMoney->loadMissing(['requester', 'recipient']);
        $payload = $this->serializeRequestMoney($requestMoney, 'sent');

        $requesterName = trim((string) $requester->name) !== ''
            ? trim((string) $requester->name)
            : '@'.ltrim(trim((string) $requester->username), '@');
        $amountText = number_format((float) $requestMoney->amount, 2, '.', '');
        $this->createRequestMoneyNotification(
            $recipient,
            'Money request received',
            "{$requesterName} requested {$amountText} {$currency} from you.",
            [
                'category' => 'request_money',
                'type' => 'request_received',
                'reference' => $requestMoney->reference,
                'request_id' => (string) $requestMoney->id,
                'amount' => (float) $requestMoney->amount,
                'currency' => $currency,
                'status' => 'PENDING',
            ],
        );

        return response()->json([
            'request' => $payload,
            'request_money' => $payload,
            'receipt' => [
                'verification_hash' => hash('sha256', $requestMoney->reference),
                'generated_at' => optional($requestMoney->created_at)?->toIso8601String(),
            ],
        ]);
    }

    public function requestMoneyHistory(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'page' => ['nullable', 'integer', 'min:1'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:200'],
            'status' => ['nullable', 'string', 'max:40'],
            'currency' => ['nullable', 'string', 'between:3,4'],
        ]);

        $limit = (int) ($validated['limit'] ?? 20);
        $this->expireVisibleRequestMoneyFor($request->user());
        $query = RequestMoney::query()
            ->where('requester_id', $request->user()->id)
            ->with(['requester', 'recipient'])
            ->latest('id');
        if (! empty($validated['status'])) {
            $query->whereRaw('UPPER(status) = ?', [strtoupper((string) $validated['status'])]);
        }
        if (! empty($validated['currency'])) {
            $query->whereRaw('UPPER(currency) = ?', [strtoupper((string) $validated['currency'])]);
        }
        $rows = $query->paginate($limit);

        return response()->json([
            'request_moneys' => collect($rows->items())
                ->map(fn (RequestMoney $row): array => $this->serializeRequestMoney($row, 'sent'))
                ->values(),
            'pagination' => [
                'current_page' => $rows->currentPage(),
                'last_page' => $rows->lastPage(),
                'total' => $rows->total(),
                'per_page' => $rows->perPage(),
            ],
        ]);
    }

    public function requestMoneyReceivedHistory(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'page' => ['nullable', 'integer', 'min:1'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:200'],
            'status' => ['nullable', 'string', 'max:40'],
            'currency' => ['nullable', 'string', 'between:3,4'],
        ]);

        $limit = (int) ($validated['limit'] ?? 20);
        $this->expireVisibleRequestMoneyFor($request->user());
        $query = RequestMoney::query()
            ->where('recipient_user_id', $request->user()->id)
            ->with(['requester', 'recipient'])
            ->latest('id');
        if (! empty($validated['status'])) {
            $query->whereRaw('UPPER(status) = ?', [strtoupper((string) $validated['status'])]);
        }
        if (! empty($validated['currency'])) {
            $query->whereRaw('UPPER(currency) = ?', [strtoupper((string) $validated['currency'])]);
        }
        $rows = $query->paginate($limit);

        return response()->json([
            'requested_moneys' => collect($rows->items())
                ->map(fn (RequestMoney $row): array => $this->serializeRequestMoney($row, 'received'))
                ->values(),
            'pagination' => [
                'current_page' => $rows->currentPage(),
                'last_page' => $rows->lastPage(),
                'total' => $rows->total(),
                'per_page' => $rows->perPage(),
            ],
        ]);
    }

    public function requestMoneyRespond(Request $request, string $requestId): JsonResponse
    {
        $validated = $request->validate([
            'action' => ['required', 'in:approve,reject'],
            'pin' => ['nullable', 'string', 'min:4', 'max:12'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);

        $item = RequestMoney::query()
            ->with(['requester', 'recipient'])
            ->where('id', $requestId)
            ->where('recipient_user_id', $request->user()->id)
            ->firstOrFail();
        $item = $this->expireRequestMoneyIfNeeded($item);

        if (strtoupper((string) $item->status) !== 'PENDING') {
            $payload = $this->serializeRequestMoney($item, 'received');

            return response()->json([
                'request_id' => (string) $item->id,
                'request' => $payload,
                'request_money' => $payload,
                'action' => $validated['action'],
                'status' => strtoupper((string) $item->status),
            ]);
        }

        if ($validated['action'] === 'reject') {
            $meta = is_array($item->meta) ? $item->meta : [];
            $meta['response_action'] = 'reject';
            $meta['response_note'] = $validated['note'] ?? null;
            // Only a request still waiting can be declined: one paid a moment ago stays paid.
            $declined = RequestMoney::query()
                ->whereKey($item->id)
                ->where('status', 'PENDING')
                ->update([
                    'status' => 'REJECTED',
                    'responded_at' => now(),
                    'meta' => json_encode(array_filter($meta, fn ($value) => $value !== null && $value !== '')),
                ]);
            $item->refresh();
            if ($declined === 0) {
                $payload = $this->serializeRequestMoney($item->loadMissing(['requester', 'recipient']), 'received');

                return response()->json([
                    'request_id' => (string) $item->id,
                    'request' => $payload,
                    'request_money' => $payload,
                    'action' => $validated['action'],
                    'status' => strtoupper((string) $item->status),
                ]);
            }
            $payload = $this->serializeRequestMoney($item->loadMissing(['requester', 'recipient']), 'received');

            if ($item->requester instanceof User) {
                $payerName = trim((string) $request->user()->name) !== ''
                    ? trim((string) $request->user()->name)
                    : '@'.ltrim(trim((string) $request->user()->username), '@');
                $this->createRequestMoneyNotification(
                    $item->requester,
                    'Money request declined',
                    "{$payerName} declined your {$item->currency} money request.",
                    [
                        'category' => 'request_money',
                        'type' => 'request_rejected',
                        'reference' => $item->reference,
                        'request_id' => (string) $item->id,
                        'amount' => (float) $item->amount,
                        'currency' => (string) $item->currency,
                        'status' => 'REJECTED',
                    ],
                );
            }

            return response()->json([
                'request_id' => (string) $item->id,
                'request' => $payload,
                'request_money' => $payload,
                'action' => 'reject',
                'status' => 'REJECTED',
            ]);
        }

        $user = $request->user();
        TransactionPin::verify($user, (string) ($validated['pin'] ?? ''));
        $amount = (float) $item->amount;

        $payerWallet = $this->walletFlow->walletFor($user, (string) $item->currency);
        // Both sides or neither: a failed credit must not leave the payer charged.
        [$debitTx, $creditTx] = DB::transaction(function () use ($user, $payerWallet, $amount, $validated, $item) {
            // Two taps at once pay once: the second waits here, then finds the request settled.
            $locked = RequestMoney::query()->whereKey($item->id)->lockForUpdate()->first();
            if (! $locked instanceof RequestMoney || strtoupper((string) $locked->status) !== 'PENDING') {
                throw ValidationException::withMessages([
                    'request' => ['This request has already been answered.'],
                ]);
            }

            $debitTx = $this->walletFlow->record(
                $user,
                $payerWallet,
                'request_money_paid',
                'debit',
                $amount,
                0,
                -$amount,
                $validated['note'] ?? 'Request money payment',
                [
                    'request_id' => $item->id,
                    'counterparty' => [
                        'type' => 'USER',
                        'name' => optional($item->requester)->name,
                        'username' => optional($item->requester)->username,
                        'mobile' => optional($item->requester)->phone,
                    ],
                ],
            );

            $creditTx = null;
            if ($item->requester) {
                $requesterWallet = $this->walletFlow->walletFor($item->requester, (string) $item->currency);
                $creditTx = $this->walletFlow->record(
                    $item->requester,
                    $requesterWallet,
                    'request_money_received',
                    'credit',
                    $amount,
                    0,
                    $amount,
                    'Request money received',
                    [
                        'request_id' => $item->id,
                        'counterparty' => [
                            'type' => 'USER',
                            'name' => $user->name,
                            'username' => $user->username,
                            'mobile' => $user->phone,
                        ],
                    ],
                );
            }

            $meta = is_array($locked->meta) ? $locked->meta : [];
            $meta['response_action'] = 'approve';
            $meta['response_note'] = $validated['note'] ?? null;
            $meta['payer_tx_ref'] = $debitTx->tx_ref;
            $meta['requester_tx_ref'] = $creditTx?->tx_ref;
            $locked->update([
                'status' => 'APPROVED',
                'responded_at' => now(),
                'completed_at' => now(),
                'meta' => array_filter($meta, fn ($value) => $value !== null && $value !== ''),
            ]);

            return [$debitTx, $creditTx];
        });

        $item->refresh();
        $payload = $this->serializeRequestMoney($item->loadMissing(['requester', 'recipient']), 'received');
        $newBalance = (float) $this->walletFlow->displayBalance($payerWallet->fresh(), (string) $item->currency);

        if ($item->requester instanceof User) {
            $payerName = trim((string) $user->name) !== ''
                ? trim((string) $user->name)
                : '@'.ltrim(trim((string) $user->username), '@');
            $amountText = number_format((float) $item->amount, 2, '.', '');
            $this->createRequestMoneyNotification(
                $item->requester,
                'Money request paid',
                "{$payerName} paid your request of {$amountText} {$item->currency}.",
                [
                    'category' => 'request_money',
                    'type' => 'request_paid',
                    'reference' => $item->reference,
                    'request_id' => (string) $item->id,
                    'amount' => (float) $item->amount,
                    'currency' => (string) $item->currency,
                    'status' => 'APPROVED',
                    'transaction_reference' => $creditTx?->tx_ref,
                ],
            );
        }

        return response()->json([
            'request_id' => (string) $item->id,
            'request' => $payload,
            'request_money' => $payload,
            'action' => 'approve',
            'status' => 'APPROVED',
            'currency' => (string) $item->currency,
            'transaction' => $this->serializeTransaction($debitTx),
            'new_balance' => $newBalance,
            'wallet' => [
                'new_balance' => $newBalance,
                'currency' => (string) $item->currency,
            ],
            'receipt' => [
                'verification_hash' => hash('sha256', $debitTx->tx_ref),
                'generated_at' => now()->toIso8601String(),
            ],
        ]);
    }

    private function expireVisibleRequestMoneyFor(User $user): void
    {
        RequestMoney::query()
            ->whereRaw('UPPER(status) = ?', ['PENDING'])
            ->whereNotNull('expires_at')
            ->where('expires_at', '<', now())
            ->where(function ($builder) use ($user): void {
                $builder->where('requester_id', $user->id)
                    ->orWhere('recipient_user_id', $user->id);
            })
            ->update([
                'status' => 'EXPIRED',
                'responded_at' => now(),
            ]);
    }

    private function expireRequestMoneyIfNeeded(RequestMoney $item): RequestMoney
    {
        if (strtoupper(trim((string) $item->status)) !== 'PENDING') {
            return $item;
        }

        if (! $item->expires_at || ! $item->expires_at->isPast()) {
            return $item;
        }

        $item->update([
            'status' => 'EXPIRED',
            'responded_at' => now(),
        ]);

        return $item->fresh(['requester', 'recipient']);
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeRequestMoney(RequestMoney $item, string $direction): array
    {
        $meta = is_array($item->meta) ? $item->meta : [];
        $requester = $this->serializeRequestMoneyParty(
            $item->requester,
            is_array($meta['requester'] ?? null) ? $meta['requester'] : null,
        );
        $recipient = $this->serializeRequestMoneyParty(
            $item->recipient,
            is_array($meta['recipient'] ?? null) ? $meta['recipient'] : null,
        );
        $status = strtoupper(trim((string) $item->status));
        $payerTransactionReference = trim((string) ($meta['payer_tx_ref'] ?? ''));
        $requesterTransactionReference = trim((string) ($meta['requester_tx_ref'] ?? ''));

        return [
            'id' => (string) $item->id,
            'reference' => (string) $item->reference,
            'trx' => (string) $item->reference,
            'amount' => (float) $item->amount,
            'fee' => 0,
            'final_amount' => (float) $item->amount,
            'total_amount' => (float) $item->amount,
            'currency' => strtoupper((string) $item->currency),
            'status' => $status,
            'status_text' => $this->formatRequestMoneyStatus($status),
            'details' => $this->requestMoneyCounterpartyText($direction, $requester, $recipient, $item),
            'note' => $item->note,
            'created_at' => optional($item->created_at)?->toIso8601String(),
            'created_at_diff' => $item->created_at?->diffForHumans(),
            'expires_at' => optional($item->expires_at)?->toIso8601String(),
            'responded_at' => optional($item->responded_at)?->toIso8601String(),
            'completed_at' => optional($item->completed_at)?->toIso8601String(),
            'is_pending' => $status === 'PENDING',
            'is_expired' => $status === 'EXPIRED',
            'is_actionable' => $direction === 'received' && $status === 'PENDING',
            'requester' => $requester,
            'recipient' => $recipient,
            'counterparty' => $direction === 'received' ? $requester : $recipient,
            'transaction_reference' => $direction === 'received'
                ? $payerTransactionReference
                : ($requesterTransactionReference !== '' ? $requesterTransactionReference : $payerTransactionReference),
            'payer_transaction_reference' => $payerTransactionReference !== '' ? $payerTransactionReference : null,
            'requester_transaction_reference' => $requesterTransactionReference !== '' ? $requesterTransactionReference : null,
            'verification_hash' => hash('sha256', (string) $item->reference),
            'status_lifecycle' => $this->buildRequestMoneyLifecycle($item, $status),
        ];
    }

    /**
     * @param  array<string, mixed>|null  $fallback
     * @return array<string, mixed>|null
     */
    private function serializeRequestMoneyParty(?User $user, ?array $fallback = null): ?array
    {
        if ($user instanceof User) {
            $username = trim((string) $user->username);
            $mobile = trim((string) $user->phone);

            return [
                'user_id' => (string) $user->id,
                'display_name' => trim((string) $user->name),
                'username' => $username !== '' ? '@'.ltrim($username, '@') : null,
                'mobile' => $mobile !== '' ? $mobile : null,
                'email' => trim((string) $user->email) !== '' ? trim((string) $user->email) : null,
                'identifier' => $username !== '' ? '@'.ltrim($username, '@') : ($mobile !== '' ? $mobile : null),
                'account_status' => trim((string) $user->account_status) !== '' ? trim((string) $user->account_status) : null,
                'avatar_url' => $user->profile_photo_path ?: null,
            ];
        }

        if ($fallback === null) {
            return null;
        }

        return [
            'user_id' => isset($fallback['user_id']) ? (string) $fallback['user_id'] : null,
            'display_name' => isset($fallback['display_name']) ? trim((string) $fallback['display_name']) : null,
            'username' => isset($fallback['username']) ? trim((string) $fallback['username']) : null,
            'mobile' => isset($fallback['mobile']) ? trim((string) $fallback['mobile']) : null,
            'email' => isset($fallback['email']) ? trim((string) $fallback['email']) : null,
            'identifier' => isset($fallback['identifier']) ? trim((string) $fallback['identifier']) : null,
            'account_status' => isset($fallback['account_status']) ? trim((string) $fallback['account_status']) : null,
            'avatar_url' => $fallback['avatar_url'] ?? null,
        ];
    }

    private function requestMoneyCounterpartyText(
        string $direction,
        ?array $requester,
        ?array $recipient,
        RequestMoney $item,
    ): string {
        $party = $direction === 'received' ? $requester : $recipient;
        $displayName = trim((string) ($party['display_name'] ?? ''));
        $identifier = trim((string) ($party['identifier'] ?? ''));
        $fallback = trim((string) $item->recipient_identifier);
        $resolved = $displayName !== '' ? $displayName : ($identifier !== '' ? $identifier : $fallback);

        if ($direction === 'received') {
            return $resolved !== '' ? "Requested by {$resolved}" : 'Incoming money request';
        }

        return $resolved !== '' ? "Requested from {$resolved}" : 'Outgoing money request';
    }

    /**
     * @return list<array<string, string|null>>
     */
    private function buildRequestMoneyLifecycle(RequestMoney $item, string $status): array
    {
        $rows = [[
            'status' => 'PENDING',
            'label' => 'Request created',
            'at' => optional($item->created_at)?->toIso8601String(),
        ]];

        if ($item->expires_at) {
            $rows[] = [
                'status' => 'EXPIRES',
                'label' => 'Expires at',
                'at' => optional($item->expires_at)?->toIso8601String(),
            ];
        }

        if ($status === 'REJECTED') {
            $rows[] = [
                'status' => 'REJECTED',
                'label' => 'Request rejected',
                'at' => optional($item->responded_at)?->toIso8601String(),
            ];
        } elseif ($status === 'APPROVED') {
            $rows[] = [
                'status' => 'APPROVED',
                'label' => 'Request approved',
                'at' => optional($item->responded_at)?->toIso8601String(),
            ];
            $rows[] = [
                'status' => 'COMPLETED',
                'label' => 'Wallet settled',
                'at' => optional($item->completed_at ?? $item->responded_at)?->toIso8601String(),
            ];
        } elseif ($status === 'EXPIRED') {
            $rows[] = [
                'status' => 'EXPIRED',
                'label' => 'Request expired',
                'at' => optional($item->responded_at ?? $item->expires_at)?->toIso8601String(),
            ];
        }

        return $rows;
    }

    private function formatRequestMoneyStatus(string $status): string
    {
        return match (strtoupper(trim($status))) {
            'APPROVED' => 'Paid',
            'REJECTED' => 'Declined',
            'EXPIRED' => 'Expired',
            default => 'Pending',
        };
    }

    /**
     * @param  array<string, mixed>  $meta
     */
    private function createRequestMoneyNotification(User $user, string $title, string $message, array $meta = []): void
    {
        $this->notifications->notify(
            $user,
            $title,
            $message,
            $meta,
            [
                'category' => 'transactions',
                'type' => (string) ($meta['type'] ?? 'request_money'),
                'email_subject' => $title,
            ],
        );
    }

    private function resolveRecipient(string $identifier): ?User
    {
        $value = trim($identifier);
        if ($value === '') {
            return null;
        }

        $email = strtolower($value);
        $username = strtolower(ltrim($value, '@'));
        $plainPhone = ltrim($value, '+');

        return User::query()
            ->where(function ($builder) use ($email, $username, $value, $plainPhone): void {
                $builder->where('email', $email)
                    ->orWhereRaw('LOWER(username) = ?', [$username])
                    ->orWhere('phone', $value)
                    ->orWhereRaw("REPLACE(phone, '+', '') = ?", [$plainPhone]);
            })
            ->first();
    }
}
