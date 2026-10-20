<?php

namespace App\Services;

use App\Models\Transaction;
use App\Models\UsdtWithdrawal;
use App\Models\User;
use App\Support\UsdtNetworks;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use RuntimeException;

/**
 * Sending USDT out of NyZen to an address the customer gives, from their own ZiiroPay
 * sub-account (SendCoins). The amount and our fee leave their USDT balance first; ZiiroPay then
 * takes the amount plus its network fee from the sub-account and sends the amount on chain.
 *
 * Nothing is paid back on a guess. A clear refusal from ZiiroPay pays the customer back at once;
 * no clear answer, a sub-account that holds too little, or a large amount waits for a person,
 * who sends it or pays it back from the admin panel. ZiiroPay's webhook (unsigned) can only mark
 * a send finished, which moves no money.
 */
class UsdtSendService
{
    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly UserNotificationService $notifications,
        private readonly ZiiropayCoinClient $ziiro,
        private readonly UsdtDepositService $deposits,
    ) {}

    public function isAvailable(): bool
    {
        return (bool) config('services.usdt.send_enabled', true) && $this->ziiro->isConfigured();
    }

    /** What we charge to send this much on the network: a fixed part, a share, and any network extra. */
    public function feeFor(string $network, float $amount): float
    {
        return round(
            (float) config('services.usdt.send_fee_fixed', 2.0)
            + $amount * (float) config('services.usdt.send_fee_percent', 0.5) / 100
            + (self::networkExtras()[strtoupper($network)] ?? 0.0),
            2,
        );
    }

    /**
     * The extra a send costs on networks where gas costs more ("ETHEREUM:5").
     *
     * @return array<string, float>
     */
    public static function networkExtras(): array
    {
        $extras = [];
        foreach (explode(',', (string) config('services.usdt.send_network_fees', '')) as $pair) {
            [$code, $fee] = array_pad(explode(':', $pair, 2), 2, '');
            if (trim($code) !== '' && is_numeric(trim($fee))) {
                $extras[strtoupper(trim($code))] = max((float) trim($fee), 0.0);
            }
        }

        return $extras;
    }

    /**
     * What the customer may send now.
     *
     * @return array{min: float, max: float, daily_max: float, sent_today: float, left_today: float}
     */
    public function limits(User $user): array
    {
        $daily = (float) config('services.usdt.send_daily_max', 10000);
        $sentToday = round((float) UsdtWithdrawal::query()
            ->where('user_id', $user->id)
            ->where('status', '!=', UsdtWithdrawal::FAILED)
            ->where('created_at', '>=', now()->subDay())
            ->sum('amount'), 2);

        return [
            'min' => (float) config('services.usdt.send_min', 10),
            'max' => (float) config('services.usdt.send_max', 5000),
            'daily_max' => $daily,
            'sent_today' => $sentToday,
            'left_today' => round(max($daily - $sentToday, 0), 2),
        ];
    }

    /**
     * Takes the amount and fee from the customer's USDT balance and sends the amount to the
     * address. Anything wrong with what was asked is thrown before any money moves.
     */
    public function send(User $user, string $network, string $toAddress, float $amount): UsdtWithdrawal
    {
        $network = strtoupper(trim($network));
        $toAddress = trim($toAddress);
        $amount = round($amount, 2);
        if (! $this->isAvailable()) {
            throw new RuntimeException('Sending USDT isn’t available right now.');
        }
        if (! UsdtNetworks::isEnabled($network, 'USDT')) {
            throw new RuntimeException('USDT can’t be sent on that network.');
        }
        if (! UsdtNetworks::isAddress($network, $toAddress)) {
            throw new RuntimeException('That isn’t a '.UsdtNetworks::label($network).' address. Check it and try again.');
        }
        if ($this->deposits->isOwnAddress($user, $network, $toAddress)) {
            throw new RuntimeException('That’s your own NyZen address: the USDT is already yours.');
        }
        $limits = $this->limits($user);
        if ($amount < $limits['min']) {
            throw new RuntimeException(sprintf('You can send %s USDT or more.', $this->plain($limits['min'])));
        }
        if ($amount > $limits['max']) {
            throw new RuntimeException(sprintf('You can send up to %s USDT at a time.', $this->plain($limits['max'])));
        }
        if ($amount > $limits['left_today']) {
            throw new RuntimeException(sprintf('You can send %s more USDT today.', $this->plain($limits['left_today'])));
        }

        $fee = $this->feeFor($network, $amount);
        // The sub-account the USDT leaves from: opened now for a customer who never had one.
        $subId = $this->deposits->subAccountId($user);

        $send = DB::transaction(function () use ($user, $network, $toAddress, $amount, $fee, $subId): UsdtWithdrawal {
            // One send at a time per customer, so two at once can't both fit under the day's limit.
            User::query()->whereKey($user->id)->lockForUpdate()->first();
            $left = $this->limits($user)['left_today'];
            if ($amount > $left) {
                throw new RuntimeException(sprintf('You can send %s more USDT today.', $this->plain($left)));
            }
            $send = UsdtWithdrawal::query()->create([
                'user_id' => $user->id,
                'coin' => 'USDT',
                'network' => $network,
                'to_address' => $toAddress,
                'amount' => $amount,
                'fee' => $fee,
                'status' => UsdtWithdrawal::SENDING,
                'sub_id' => $subId,
                'mode' => $this->ziiro->mode(),
            ]);
            // Too little in the balance throws here, and nothing is kept.
            $tx = $this->walletFlow->record(
                $user,
                $this->walletFlow->walletFor($user, 'USDT'),
                'usdt_send',
                'debit',
                $amount,
                $fee,
                -round($amount + $fee, 2),
                'USDT sent on '.UsdtNetworks::label($network),
                [
                    'network' => $network,
                    'network_name' => UsdtNetworks::name($network),
                    'to_address' => $toAddress,
                    'usdt_withdrawal_id' => $send->id,
                    'recipient_gets' => $amount,
                    'counterparty' => ['type' => 'CRYPTO', 'name' => $this->short($toAddress), 'account' => $toAddress],
                ],
                'pending',
                idempotencyKey: 'usdt-send:'.$send->id,
            );
            $send->update(['transaction_ref' => $tx->tx_ref]);

            return $send;
        });

        $reviewAbove = (float) config('services.usdt.send_review_above', 1000);
        if ($amount > $reviewAbove) {
            return $this->hold($send, sprintf('Above %s USDT: checked by a person first.', $this->plain($reviewAbove)), tellCustomer: true);
        }

        return $this->deliver($send);
    }

    /** A person sends a send that was waiting. */
    public function approve(UsdtWithdrawal $send): UsdtWithdrawal
    {
        $claimed = DB::transaction(function () use ($send): bool {
            $locked = UsdtWithdrawal::query()->whereKey($send->id)->lockForUpdate()->first();
            if (! $locked instanceof UsdtWithdrawal || $locked->status !== UsdtWithdrawal::REVIEW) {
                return false;
            }
            $locked->update(['status' => UsdtWithdrawal::SENDING, 'hold_reason' => null]);

            return true;
        });
        if (! $claimed) {
            throw new RuntimeException('This send is already '.($send->fresh()->status ?? $send->status).'.');
        }

        return $this->deliver($send->fresh() ?? $send);
    }

    /** Hands the send to ZiiroPay: it goes, it is paid back, or it waits for a person. */
    private function deliver(UsdtWithdrawal $send): UsdtWithdrawal
    {
        $user = User::query()->findOrFail($send->user_id);
        $amount = (float) $send->amount;

        // The sub-account must hold the amount itself; ZiiroPay's fee comes on top of that.
        try {
            $held = data_get($this->deposits->subAccount((string) $send->sub_id), 'data.usdt_balance');
        } catch (RuntimeException) {
            $held = null;
        }
        if (is_numeric($held) && (float) $held < $amount) {
            return $this->hold($send, sprintf('The customer’s ZiiroPay sub-account holds %s USDT, less than the %s to send.', number_format((float) $held, 2), number_format($amount, 2)));
        }

        try {
            $response = $this->ziiro->call('POST', 'SendCoins', [
                'sub_id' => (string) $send->sub_id,
                'token' => 'USDT',
                'chain' => UsdtNetworks::chain($send->network),
                'amount' => number_format($amount, 6, '.', ''),
                'to_address' => $send->to_address,
            ], 'send USDT', $user, 'We couldn’t send your USDT just now.');
        } catch (ZiiropayRefused $refused) {
            return $this->payBack($send, 'ZiiroPay refused it'.($refused->providerMessage !== '' ? ': '.$refused->providerMessage : '.'));
        } catch (RuntimeException) {
            return $this->hold($send, 'No clear answer from ZiiroPay: check its dashboard for this send before sending it again or paying it back.');
        }

        $data = (array) ($response['data'] ?? []);
        $providerFee = is_numeric($data['fee'] ?? null) ? (float) $data['fee'] : null;
        $send->update([
            'status' => UsdtWithdrawal::SUBMITTED,
            'provider_reference' => trim((string) ($data['reference'] ?? '')) ?: null,
            'provider_fee' => $providerFee,
            'provider_payload' => ['submit' => $data],
            'submitted_at' => now(),
        ]);
        if ($providerFee !== null && $providerFee > (float) $send->fee) {
            Log::warning('ZiiroPay took more to send USDT than we charged', ['usdt_withdrawal_id' => $send->id, 'network' => $send->network, 'charged' => (float) $send->fee, 'ziiropay_fee' => $providerFee]);
        }
        if (in_array(strtolower((string) ($data['status'] ?? '')), ['completed', 'complete', 'success', 'successful'], true)) {
            return $this->complete($send->fresh() ?? $send, null);
        }

        return $send->fresh() ?? $send;
    }

    /** Waits for a person, with the reason. The money stays out of the customer's balance meanwhile. */
    private function hold(UsdtWithdrawal $send, string $reason, bool $tellCustomer = false): UsdtWithdrawal
    {
        $send->update(['status' => UsdtWithdrawal::REVIEW, 'hold_reason' => mb_substr($reason, 0, 190)]);
        if ($tellCustomer) {
            $this->tell($send, 'USDT send being checked', sprintf('Large sends are checked by our team first: your %s USDT will be on its way shortly.', number_format((float) $send->amount, 2)));
        }

        return $send->fresh() ?? $send;
    }

    /** ZiiroPay says the send went; on chain, with its hash when known. Told to the customer once. */
    public function complete(UsdtWithdrawal $send, ?string $hash): UsdtWithdrawal
    {
        $done = DB::transaction(function () use ($send, $hash): bool {
            $locked = UsdtWithdrawal::query()->whereKey($send->id)->lockForUpdate()->first();
            if (! $locked instanceof UsdtWithdrawal || $locked->status !== UsdtWithdrawal::SUBMITTED) {
                return false;
            }
            $locked->update(['status' => UsdtWithdrawal::COMPLETED, 'tx_hash' => $hash ?: $locked->tx_hash, 'completed_at' => now(), 'hold_reason' => null]);
            Transaction::query()->where('tx_ref', (string) $locked->transaction_ref)->update(['status' => 'success']);

            return true;
        });
        $fresh = $send->fresh() ?? $send;
        if ($done) {
            $this->tell($fresh, 'USDT sent', sprintf('%s USDT reached %s on %s.', number_format((float) $fresh->amount, 2), $this->short($fresh->to_address), UsdtNetworks::name($fresh->network)));
        }

        return $fresh;
    }

    /** Not sent: the amount and our fee go back to the customer's USDT balance, once. */
    public function payBack(UsdtWithdrawal $send, string $reason): UsdtWithdrawal
    {
        $paid = DB::transaction(function () use ($send, $reason): bool {
            $locked = UsdtWithdrawal::query()->whereKey($send->id)->lockForUpdate()->first();
            if (! $locked instanceof UsdtWithdrawal || ! in_array($locked->status, [UsdtWithdrawal::SENDING, UsdtWithdrawal::REVIEW, UsdtWithdrawal::SUBMITTED], true)) {
                return false;
            }
            $user = User::query()->findOrFail($locked->user_id);
            $total = $locked->totalDebit();
            $refund = $this->walletFlow->record(
                $user,
                $this->walletFlow->walletFor($user, 'USDT'),
                'usdt_send_refund',
                'credit',
                $total,
                (float) $locked->fee,
                $total,
                'USDT send returned',
                [
                    'reversal_for' => $locked->transaction_ref,
                    'network' => $locked->network,
                    'usdt_withdrawal_id' => $locked->id,
                    'counterparty' => ['type' => 'SYSTEM', 'name' => 'NyZen'],
                ],
                idempotencyKey: 'refund:usdt-send:'.$locked->id,
            );
            $locked->update(['status' => UsdtWithdrawal::FAILED, 'hold_reason' => mb_substr($reason, 0, 190), 'refund_ref' => $refund->tx_ref]);
            Transaction::query()->where('tx_ref', (string) $locked->transaction_ref)->update(['status' => 'failed']);

            return true;
        });
        if (! $paid) {
            throw new RuntimeException('This send is already '.($send->fresh()->status ?? $send->status).'.');
        }

        return $send->fresh() ?? $send;
    }

    /**
     * ZiiroPay's webhook for a send (coin.transfer.success). Unsigned, so it can only finish a
     * send ZiiroPay accepted from us, matched by its own reference; it never moves money.
     *
     * @param  array<string, mixed>  $payload
     */
    public function handleWebhook(array $payload): ?UsdtWithdrawal
    {
        $reference = trim((string) ($payload['reference'] ?? ''));
        $send = $reference !== '' ? UsdtWithdrawal::query()->where('provider_reference', $reference)->first() : null;
        if (! $send instanceof UsdtWithdrawal) {
            return null;
        }
        $event = strtolower((string) ($payload['event'] ?? ''));
        $status = strtolower((string) ($payload['status'] ?? ''));
        if (str_contains($event, 'fail') || in_array($status, ['failed', 'rejected', 'reversed'], true)) {
            // Told it failed, by a message anyone could send: a person checks before paying back.
            return $send->status === UsdtWithdrawal::SUBMITTED
                ? $this->hold($send, 'ZiiroPay reported this send failed: check its dashboard, then pay it back.')
                : $send;
        }
        if (str_contains($event, 'success') || in_array($status, ['success', 'successful', 'completed'], true)) {
            return $this->complete($send, trim((string) ($payload['hash'] ?? '')) ?: null);
        }

        return $send;
    }

    /**
     * Sends ZiiroPay accepted but hasn't been heard of since: finished once the sub-account's
     * history lists them completed. Returns how many were finished.
     */
    public function confirmSubmitted(int $limit = 200): int
    {
        $finished = 0;
        UsdtWithdrawal::query()
            ->where('status', UsdtWithdrawal::SUBMITTED)
            ->where('submitted_at', '<=', now()->subMinute())
            ->where('submitted_at', '>=', now()->subDays(7))
            ->whereNotNull('provider_reference')
            ->orderBy('submitted_at')
            ->limit($limit)
            ->get()
            ->each(function (UsdtWithdrawal $send) use (&$finished): void {
                try {
                    $history = $this->deposits->subAccountHistory((string) $send->sub_id);
                } catch (RuntimeException) {
                    return;
                }
                foreach ((array) ($history['data'] ?? []) as $row) {
                    if (! is_array($row) || strtolower((string) ($row['trx_type'] ?? '')) !== 'debit') {
                        continue;
                    }
                    $details = (string) ($row['details'] ?? '');
                    $reference = (string) $send->provider_reference;
                    if ((string) ($row['trx'] ?? '') !== $reference && ! str_contains($details, $reference)) {
                        continue;
                    }
                    if (in_array(strtolower((string) ($row['status'] ?? '')), ['completed', 'complete', 'success', 'successful'], true)) {
                        $hash = preg_match('/Hash:\s*([A-Za-z0-9_\-]+)/i', $details, $m) ? $m[1] : null;
                        $this->complete($send, $hash);
                        $finished++;
                    } elseif (in_array(strtolower((string) ($row['status'] ?? '')), ['failed', 'rejected', 'reversed'], true)) {
                        $this->hold($send, 'ZiiroPay’s history shows this send failed: check its dashboard, then pay it back.');
                    }

                    return;
                }
            });

        return $finished;
    }

    /**
     * A send as the app shows it.
     *
     * @return array<string, mixed>
     */
    public function forApp(UsdtWithdrawal $send): array
    {
        return [
            'id' => $send->id,
            'coin' => $send->coin,
            'network' => $send->network,
            'network_name' => UsdtNetworks::name($send->network),
            'to_address' => $send->to_address,
            'amount' => (float) $send->amount,
            'fee' => (float) $send->fee,
            'total' => $send->totalDebit(),
            // sending and review both read as "on its way" to the customer: a person is on it.
            'status' => match ($send->status) {
                UsdtWithdrawal::COMPLETED => 'completed',
                UsdtWithdrawal::FAILED => 'returned',
                UsdtWithdrawal::SUBMITTED => 'sending',
                default => 'checking',
            },
            'tx_hash' => $send->tx_hash,
            'explorer_url' => $send->tx_hash ? UsdtNetworks::explorerUrl($send->network, $send->tx_hash) : null,
            'transaction_ref' => $send->transaction_ref,
            'created_at' => $send->created_at?->toIso8601String(),
            'completed_at' => $send->completed_at?->toIso8601String(),
        ];
    }

    private function tell(UsdtWithdrawal $send, string $title, string $body): void
    {
        $user = User::query()->find($send->user_id);
        if ($user instanceof User) {
            $this->notifications->notify($user, $title, $body,
                ['category' => 'transactions', 'type' => 'usdt_send', 'reference' => $send->transaction_ref, 'status' => $send->status],
                ['category' => 'transactions', 'type' => 'usdt_send'],
            );
        }
    }

    /** "TXDUzr…fifLF": enough of an address to recognise it. */
    private function short(string $address): string
    {
        return strlen($address) > 14 ? substr($address, 0, 6).'…'.substr($address, -5) : $address;
    }

    private function plain(float $value): string
    {
        return rtrim(rtrim(number_format($value, 2, '.', ','), '0'), '.');
    }
}
