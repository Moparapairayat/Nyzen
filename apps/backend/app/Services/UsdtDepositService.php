<?php

namespace App\Services;

use App\Models\LedgerAccount;
use App\Models\ProviderSetting;
use App\Models\UsdtDeposit;
use App\Models\UsdtDepositAddress;
use App\Models\User;
use App\Services\Ledger\LedgerService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * USDT deposits through Strowallet: each customer gets a permanent TRON (TRC20) address, and
 * what arrives on it goes into their USDT balance.
 *
 * Strowallet's webhook carries no signature, so it is only a nudge: a deposit is credited only
 * once Strowallet's own history for that address shows the same hash, amount and success. Anything
 * that can't be confirmed that way, or is unusually small or large, waits for a person.
 */
class UsdtDepositService
{
    private string $publicKey;

    private string $mode;

    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly UserNotificationService $notifications,
    ) {
        $settings = ProviderSetting::resolve();
        $this->publicKey = trim((string) ($settings?->strowallet_public_key ?: config('services.strowallet.public_key', '')));
        $mode = strtolower(trim((string) ($settings?->strowallet_mode ?: config('services.strowallet.mode', 'live'))));
        $this->mode = in_array($mode, ['sandbox', 'test'], true) ? 'sandbox' : 'live';
    }

    public function isConfigured(): bool
    {
        return $this->publicKey !== '';
    }

    /**
     * The customer's address, made on first use and kept for good. One made while Strowallet was
     * in sandbox is a placeholder that can receive nothing, so once live it is replaced by a real
     * one (the deposit history stays with the customer); a live address is never given up.
     */
    public function addressFor(User $user): UsdtDepositAddress
    {
        $existing = UsdtDepositAddress::query()->where('user_id', $user->id)->first();
        if ($existing instanceof UsdtDepositAddress && ! $this->isPlaceholderNow($existing)) {
            return $existing;
        }
        if (! $this->isConfigured()) {
            throw new RuntimeException('USDT deposits are not available right now.');
        }

        $token = Str::random(48);
        $response = Http::timeout(30)->asJson()->post((string) config('services.strowallet.usdt.address_endpoint'), [
            'public_key' => $this->publicKey,
            'label' => 'nyzen-user-'.$user->id,
            'email' => (string) $user->email,
            'webhook_url' => rtrim((string) config('app.url'), '/').'/api/v1/webhooks/usdt/'.$token,
            'mode' => $this->mode,
        ]);
        $address = trim((string) $response->json('address'));
        // Live, only a real TRON address is ever shown: money sent anywhere else is lost.
        $usable = $address !== '' && ($this->mode !== 'live' || self::isTronAddress($address));
        if (! $response->successful() || ! $usable) {
            throw new RuntimeException('We couldn’t make your USDT address just now. Try again in a moment.');
        }

        $fields = [
            'network' => 'TRC20',
            'address' => $address,
            'mode' => $this->mode,
            'webhook_token_hash' => hash('sha256', $token),
            'last_checked_at' => null,
        ];
        if ($existing instanceof UsdtDepositAddress) {
            $existing->update($fields);

            return $existing->fresh() ?? $existing;
        }

        return UsdtDepositAddress::query()->create(['user_id' => $user->id] + $fields);
    }

    /** A TRON (TRC20) address: base58, starting with T, 34 characters. */
    public static function isTronAddress(string $address): bool
    {
        return (bool) preg_match('/^T[1-9A-HJ-NP-Za-km-z]{33}$/', $address);
    }

    private function isPlaceholderNow(UsdtDepositAddress $address): bool
    {
        return $this->mode === 'live' && ($address->mode !== 'live' || ! self::isTronAddress($address->address));
    }

    /**
     * Whether Strowallet holds enough for every customer's USDT: the sum of all USDT balances
     * against Strowallet's USD balance (its API reports no separate USDT balance), plus the
     * deposits still waiting for a person.
     *
     * @return array{owed: float, strowallet_usd: float|null, short_by: float, held_count: int, held_amount: float, ok: bool}
     */
    public function reconcile(): array
    {
        $owedMinor = (int) LedgerAccount::query()
            ->where('purpose', LedgerService::PURPOSE_WALLET)
            ->where('currency', 'USDT')
            ->sum('balance_minor');
        $owed = round($owedMinor / 100, 2);

        $strowallet = null;
        try {
            $response = Http::timeout(30)->get('https://strowallet.com/api/wallet/balance/USD', ['public_key' => $this->publicKey]);
            if ($response->successful() && is_numeric($response->json('balance'))) {
                $strowallet = round((float) $response->json('balance'), 2);
            }
        } catch (\Throwable) {
            // Reported as unknown below.
        }

        $held = UsdtDeposit::query()->where('status', UsdtDeposit::HELD);
        $shortBy = $strowallet === null ? 0.0 : round(max($owed - $strowallet, 0), 2);

        return [
            'owed' => $owed,
            'strowallet_usd' => $strowallet,
            'short_by' => $shortBy,
            'held_count' => (clone $held)->count(),
            'held_amount' => round((float) (clone $held)->sum('amount'), 2),
            'ok' => $strowallet !== null && $shortBy <= 0,
        ];
    }

    /** The address a webhook's secret token belongs to, if any. */
    public function addressForToken(string $token): ?UsdtDepositAddress
    {
        return UsdtDepositAddress::query()->where('webhook_token_hash', hash('sha256', $token))->first();
    }

    /**
     * Looks at what Strowallet says has arrived on the address and settles every incoming
     * transfer not seen before. Returns the deposits it settled.
     *
     * @return list<UsdtDeposit>
     */
    public function sync(UsdtDepositAddress $address): array
    {
        $response = Http::timeout(30)->get((string) config('services.strowallet.usdt.history_endpoint'), [
            'address' => $address->address,
            'public_key' => $this->publicKey,
        ]);
        $address->forceFill(['last_checked_at' => now()])->save();
        if (! $response->successful()) {
            return [];
        }

        $settled = [];
        foreach ($this->incomingTransfers((array) $response->json(), $address->address) as $transfer) {
            $deposit = $this->settle($address, $transfer);
            if ($deposit instanceof UsdtDeposit) {
                $settled[] = $deposit;
            }
        }

        return $settled;
    }

    /**
     * A webhook arrived: it is believed only as far as the history confirms it.
     *
     * @param  array<string, mixed>  $payload
     */
    public function handleWebhook(UsdtDepositAddress $address, array $payload): ?UsdtDeposit
    {
        $hash = trim((string) ($payload['hash'] ?? ''));
        $this->sync($address);

        if ($hash === '' || UsdtDeposit::query()->where('tx_hash', $hash)->exists()) {
            return $hash === '' ? null : UsdtDeposit::query()->where('tx_hash', $hash)->first();
        }

        // Told about money the history doesn't show (yet): someone looks at it, nothing is credited.
        $incoming = strtolower((string) ($payload['type'] ?? '')) === 'credit'
            || str_contains(strtolower((string) ($payload['event'] ?? '')), 'receiv')
            || str_contains(strtolower((string) ($payload['event'] ?? '')), 'deposit');
        if (! $incoming) {
            return null;
        }

        return UsdtDeposit::query()->create([
            'user_id' => $address->user_id,
            'usdt_deposit_address_id' => $address->id,
            'tx_hash' => $hash,
            'amount' => (float) ($payload['amount'] ?? 0),
            'status' => UsdtDeposit::HELD,
            'hold_reason' => 'Reported by webhook but not found in Strowallet history.',
            'provider_payload' => ['webhook' => $payload],
        ]);
    }

    /** A person has checked a held deposit and approves it. */
    public function approve(UsdtDeposit $deposit): UsdtDeposit
    {
        if ($deposit->status !== UsdtDeposit::HELD) {
            throw new RuntimeException("This deposit is already {$deposit->status}.");
        }

        return $this->credit($deposit, (float) $deposit->amount);
    }

    public function reject(UsdtDeposit $deposit, string $reason): UsdtDeposit
    {
        if ($deposit->status !== UsdtDeposit::HELD) {
            throw new RuntimeException("This deposit is already {$deposit->status}.");
        }
        $deposit->update(['status' => UsdtDeposit::REJECTED, 'hold_reason' => $reason]);

        return $deposit->fresh() ?? $deposit;
    }

    /**
     * @param  array{hash: string, amount: float, raw: array<string, mixed>}  $transfer
     */
    private function settle(UsdtDepositAddress $address, array $transfer): ?UsdtDeposit
    {
        $existing = UsdtDeposit::query()->where('tx_hash', $transfer['hash'])->first();
        // Held earlier because the history didn't show it yet: now it does.
        if ($existing instanceof UsdtDeposit) {
            if ($existing->status === UsdtDeposit::HELD && str_contains((string) $existing->hold_reason, 'not found in Strowallet history')) {
                $existing->update(['amount' => $transfer['amount'], 'hold_reason' => null, 'provider_payload' => ['history' => $transfer['raw']]]);

                return $this->decide($existing->fresh() ?? $existing);
            }

            return null;
        }

        $deposit = UsdtDeposit::query()->create([
            'user_id' => $address->user_id,
            'usdt_deposit_address_id' => $address->id,
            'tx_hash' => $transfer['hash'],
            'amount' => $transfer['amount'],
            'status' => UsdtDeposit::HELD,
            'provider_payload' => ['history' => $transfer['raw']],
        ]);

        return $this->decide($deposit);
    }

    private function decide(UsdtDeposit $deposit): UsdtDeposit
    {
        $amount = (float) $deposit->amount;
        $min = (float) config('services.strowallet.usdt.min_deposit', 5);
        $reviewAbove = (float) config('services.strowallet.usdt.review_above', 2000);

        if ($amount < $min) {
            $deposit->update(['hold_reason' => "Below the {$min} USDT minimum."]);

            return $deposit->fresh() ?? $deposit;
        }
        if ($amount > $reviewAbove) {
            $deposit->update(['hold_reason' => "Above {$reviewAbove} USDT: checked by a person first."]);
            $this->tell($deposit, 'USDT received, being checked', sprintf('We got %.2f USDT. Large deposits are checked by our team first; it’ll be in your wallet shortly.', $amount));

            return $deposit->fresh() ?? $deposit;
        }

        return $this->credit($deposit, $amount);
    }

    private function credit(UsdtDeposit $deposit, float $amount): UsdtDeposit
    {
        $user = User::query()->findOrFail($deposit->user_id);
        // Strowallet's own deposit fee is passed on: a fixed part plus a share of the amount.
        $fee = min($amount, round(
            (float) config('services.strowallet.usdt.fee_fixed', 0.2)
            + $amount * (float) config('services.strowallet.usdt.fee_percent', 1.5) / 100,
            2,
        ));
        $credited = round($amount - $fee, 2);

        DB::transaction(function () use ($deposit, $user, $fee, $credited): void {
            $locked = UsdtDeposit::query()->whereKey($deposit->id)->lockForUpdate()->firstOrFail();
            if ($locked->status === UsdtDeposit::CREDITED) {
                return;
            }
            // A credit's fee argument means a fee handed back, so the deposit fee stays on the
            // deposit record and only what the customer receives is booked here.
            $tx = $this->walletFlow->record(
                $user,
                $this->walletFlow->walletFor($user, 'USDT'),
                'add_money',
                'credit',
                $credited,
                0,
                $credited,
                'USDT deposit',
                [
                    'method_code' => 'USDT_TRC20',
                    'network' => 'TRC20',
                    'tx_hash' => $locked->tx_hash,
                    'counterparty' => ['type' => 'SYSTEM', 'name' => 'USDT (TRC20)'],
                ],
                idempotencyKey: 'usdt:'.$locked->tx_hash,
            );
            $locked->update([
                'status' => UsdtDeposit::CREDITED,
                'fee' => $fee,
                'credited_amount' => $credited,
                'hold_reason' => null,
                'transaction_ref' => $tx->tx_ref,
                'credited_at' => now(),
            ]);
        });

        $fresh = $deposit->fresh() ?? $deposit;
        if ($fresh->status === UsdtDeposit::CREDITED) {
            $this->tell($fresh, 'USDT deposit received', sprintf('%.2f USDT is in your wallet.', $credited));
        }

        return $fresh;
    }

    private function tell(UsdtDeposit $deposit, string $title, string $body): void
    {
        $user = User::query()->find($deposit->user_id);
        if ($user instanceof User) {
            $this->notifications->notify($user, $title, $body,
                ['category' => 'transactions', 'type' => 'usdt_deposit', 'reference' => $deposit->tx_hash, 'status' => $deposit->status],
                ['category' => 'transactions', 'type' => 'usdt_deposit'],
            );
        }
    }

    /**
     * The incoming, successful transfers in a history reply. Strowallet hasn't published the
     * shape of this reply, so it is read loosely: any list of records that carry a hash and an
     * amount, kept only when clearly incoming to this address and clearly successful.
     *
     * @param  array<mixed>  $payload
     * @return list<array{hash: string, amount: float, raw: array<string, mixed>}>
     */
    public function incomingTransfers(array $payload, string $address): array
    {
        $records = [];
        $walk = function ($node) use (&$walk, &$records): void {
            if (! is_array($node)) {
                return;
            }
            $hash = $node['hash'] ?? $node['txid'] ?? $node['tx_hash'] ?? $node['transaction_hash'] ?? null;
            if (is_string($hash) && isset($node['amount'])) {
                $records[] = $node;

                return;
            }
            foreach ($node as $child) {
                $walk($child);
            }
        };
        $walk($payload);

        $mine = strtolower($address);
        $out = [];
        foreach ($records as $record) {
            $status = strtolower((string) ($record['status'] ?? ''));
            if (! in_array($status, ['success', 'successful', 'confirmed', 'completed'], true)) {
                continue;
            }
            $type = strtolower((string) ($record['type'] ?? $record['direction'] ?? ''));
            $to = strtolower((string) ($record['to'] ?? $record['to_address'] ?? ''));
            $incoming = in_array($type, ['credit', 'receive', 'received', 'deposit', 'incoming', 'in'], true)
                || ($type === '' && $to !== '' && $to === $mine);
            $currency = strtoupper((string) ($record['currency'] ?? 'USDT'));
            $amount = (float) $record['amount'];
            if (! $incoming || $currency !== 'USDT' || $amount <= 0) {
                continue;
            }
            $out[] = [
                'hash' => (string) ($record['hash'] ?? $record['txid'] ?? $record['tx_hash'] ?? $record['transaction_hash']),
                'amount' => round($amount, 6),
                'raw' => $record,
            ];
        }

        return $out;
    }
}
