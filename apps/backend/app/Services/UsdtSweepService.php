<?php

namespace App\Services;

use App\Models\UsdtDeposit;
use App\Models\UsdtDepositAddress;
use App\Models\UsdtSweep;
use App\Models\UsdtWithdrawal;
use App\Models\User;
use App\Models\ZiiropaySubaccount;
use App\Support\UsdtNetworks;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use RuntimeException;

/**
 * Moves NyZen's part of each customer's ZiiroPay sub-account to NyZen's main ZiiroPay account,
 * which pays for cards. ZiiroPay has no internal transfer: it goes on chain with SendCoins to the
 * main account's own USDT address, for 1.50 USDT each time.
 *
 * NyZen's part is what the sub-account holds beyond what the customer still owns there: their
 * USDT balance, their USDT sends not yet handed over, and their deposits waiting for a person.
 * That leaves the USDT that was added to their USD balance, and the deposit fees. A sub-account
 * with a deposit in the last hour is left alone, as ZiiroPay counts deposits in its balance
 * before they are confirmed. Only USDT moves (the main address takes USDT only).
 */
class UsdtSweepService
{
    /** A deposit this recent may be in ZiiroPay's balance before it is in ours. */
    private const QUIET_MINUTES = 60;

    public function __construct(
        private readonly ZiiropayCoinClient $ziiro,
        private readonly UsdtDepositService $deposits,
        private readonly WalletFlowService $wallets,
    ) {}

    /** Turned on, with a real USDT address on a network USDT runs on, and ZiiroPay reachable. */
    public function isReady(): bool
    {
        $network = $this->network();

        return (bool) config('services.usdt.sweep_enabled', false)
            && $this->ziiro->isConfigured()
            && UsdtNetworks::supports($network, 'USDT')
            && UsdtNetworks::isAddress($network, $this->address());
    }

    /**
     * Moves what may be moved from every sub-account. Returns how many moves were made.
     */
    public function run(int $limit = 500): int
    {
        if (! $this->isReady()) {
            return 0;
        }
        $made = 0;
        ZiiropaySubaccount::query()
            ->where('mode', $this->ziiro->mode())
            ->orderBy('id')
            ->limit($limit)
            ->get()
            ->each(function (ZiiropaySubaccount $sub) use (&$made): void {
                try {
                    if ($this->sweep($sub) instanceof UsdtSweep) {
                        $made++;
                    }
                } catch (\Throwable $e) {
                    // One sub-account failing doesn't stop the rest; it is tried again next run.
                    report($e);
                }
            });

        return $made;
    }

    /**
     * What the sub-account holds, what of it the customer still owns, and what NyZen may move
     * (after ZiiroPay's fee for moving it). Null held when ZiiroPay couldn't be read.
     *
     * @return array{held: float|null, keep: float, movable: float}
     */
    public function movable(ZiiropaySubaccount $sub): array
    {
        try {
            $held = data_get($this->deposits->subAccount($sub->sub_id), 'data.usdt_balance');
        } catch (RuntimeException) {
            $held = null;
        }
        $user = User::query()->find($sub->user_id);
        if (! is_numeric($held) || ! $user instanceof User) {
            return ['held' => null, 'keep' => 0.0, 'movable' => 0.0];
        }

        $usdtBalance = $this->wallets->displayBalance($this->wallets->walletFor($user, 'USDT'), 'USDT');
        // Sends already out of the customer's balance but not yet out of the sub-account.
        $pendingSends = UsdtWithdrawal::query()
            ->where('user_id', $user->id)
            ->whereIn('status', [UsdtWithdrawal::SENDING, UsdtWithdrawal::REVIEW]);
        $sendsOwed = (float) (clone $pendingSends)->sum('amount') + (clone $pendingSends)->count() * $this->providerFee();
        $depositsWaiting = (float) UsdtDeposit::query()
            ->where('user_id', $user->id)
            ->where('coin', 'USDT')
            ->where('status', UsdtDeposit::HELD)
            ->sum('amount');

        $keep = round($usdtBalance + $sendsOwed + $depositsWaiting, 6);
        $movable = floor(((float) $held - $keep - $this->providerFee()) * 100) / 100;

        return ['held' => round((float) $held, 6), 'keep' => $keep, 'movable' => max($movable, 0.0)];
    }

    /** Moves the sub-account's movable USDT to the main account, when there is enough of it. */
    public function sweep(ZiiropaySubaccount $sub): ?UsdtSweep
    {
        $lock = Cache::lock('usdt-sweep:'.$sub->sub_id, 300);
        if (! $lock->get()) {
            return null;
        }
        try {
            $recentDeposit = UsdtDeposit::query()
                ->where('user_id', $sub->user_id)
                ->where('created_at', '>=', now()->subMinutes(self::QUIET_MINUTES))
                ->exists();
            if ($recentDeposit) {
                return null;
            }
            // Anything that arrived since the last look is settled first, so it is counted as
            // the customer's before anything moves.
            $address = UsdtDepositAddress::query()->where('sub_id', $sub->sub_id)->first();
            if ($address instanceof UsdtDepositAddress) {
                $this->deposits->sync($address);
                if (UsdtDeposit::query()->where('user_id', $sub->user_id)->where('created_at', '>=', now()->subMinutes(self::QUIET_MINUTES))->exists()) {
                    return null;
                }
            }

            $amount = $this->movable($sub)['movable'];
            if ($amount < (float) config('services.usdt.sweep_min', 50)) {
                return null;
            }

            return $this->send($sub, $amount);
        } finally {
            $lock->release();
        }
    }

    private function send(ZiiropaySubaccount $sub, float $amount): UsdtSweep
    {
        $row = [
            'user_id' => $sub->user_id,
            'sub_id' => $sub->sub_id,
            'network' => $this->network(),
            'to_address' => $this->address(),
            'amount' => $amount,
        ];
        try {
            $response = $this->ziiro->call('POST', 'SendCoins', [
                'sub_id' => $sub->sub_id,
                'token' => 'USDT',
                'chain' => UsdtNetworks::chain($this->network()),
                'amount' => number_format($amount, 6, '.', ''),
                'to_address' => $this->address(),
            ], 'move USDT to the main account', null, 'ZiiroPay refused the move.');
        } catch (ZiiropayRefused $refused) {
            Log::warning('ZiiroPay refused to move USDT to the main account.', ['sub_id' => $sub->sub_id, 'amount' => $amount, 'message' => $refused->providerMessage]);

            return UsdtSweep::query()->create($row + ['status' => UsdtSweep::FAILED, 'failure_reason' => mb_substr('Refused: '.$refused->providerMessage, 0, 190)]);
        } catch (RuntimeException $unclear) {
            // Whether it went is unknown. Nothing is lost either way: the next run reads the
            // sub-account's balance afresh, so what went is not moved twice.
            Log::warning('No clear answer from ZiiroPay on moving USDT to the main account.', ['sub_id' => $sub->sub_id, 'amount' => $amount]);

            return UsdtSweep::query()->create($row + ['status' => UsdtSweep::FAILED, 'failure_reason' => 'No clear answer from ZiiroPay: check its dashboard.']);
        }

        $data = (array) ($response['data'] ?? []);

        return UsdtSweep::query()->create($row + [
            'status' => UsdtSweep::SUBMITTED,
            'provider_reference' => trim((string) ($data['reference'] ?? '')) ?: null,
            'provider_fee' => is_numeric($data['fee'] ?? null) ? (float) $data['fee'] : $this->providerFee(),
            'provider_payload' => ['submit' => $data],
        ]);
    }

    /**
     * Moves ZiiroPay accepted, finished once the sub-account's history lists them completed,
     * with their hash. Returns how many were finished.
     */
    public function confirmSubmitted(int $limit = 200): int
    {
        $finished = 0;
        UsdtSweep::query()
            ->where('status', UsdtSweep::SUBMITTED)
            ->whereNotNull('provider_reference')
            ->where('created_at', '>=', now()->subDays(7))
            ->orderBy('id')
            ->limit($limit)
            ->get()
            ->each(function (UsdtSweep $sweep) use (&$finished): void {
                try {
                    $history = $this->deposits->subAccountHistory($sweep->sub_id);
                } catch (RuntimeException) {
                    return;
                }
                foreach ((array) ($history['data'] ?? []) as $row) {
                    if (! is_array($row) || (string) ($row['trx'] ?? '') !== (string) $sweep->provider_reference) {
                        continue;
                    }
                    if (in_array(strtolower((string) ($row['status'] ?? '')), ['completed', 'complete', 'success', 'successful'], true)) {
                        $details = (string) ($row['details'] ?? '');
                        $sweep->update([
                            'status' => UsdtSweep::COMPLETED,
                            'tx_hash' => preg_match('/Hash:\s*([A-Za-z0-9_\-]+)/i', $details, $m) ? $m[1] : null,
                            'completed_at' => now(),
                        ]);
                        $finished++;
                    }

                    return;
                }
            });

        return $finished;
    }

    /** What has left the sub-accounts for the main account so far, fees included. */
    public function totalMoved(): float
    {
        return round((float) UsdtSweep::query()
            ->whereIn('status', [UsdtSweep::SUBMITTED, UsdtSweep::COMPLETED])
            ->selectRaw('COALESCE(SUM(amount + COALESCE(provider_fee, 0)), 0) as total')
            ->value('total'), 2);
    }

    private function providerFee(): float
    {
        return (float) config('services.usdt.provider_send_fee', 1.5);
    }

    private function network(): string
    {
        return strtoupper(trim((string) config('services.usdt.sweep_network', 'BEP20')));
    }

    private function address(): string
    {
        return trim((string) config('services.usdt.sweep_address', ''));
    }
}
