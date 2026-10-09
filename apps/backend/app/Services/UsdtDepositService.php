<?php

namespace App\Services;

use App\Models\LedgerAccount;
use App\Models\UsdtDeposit;
use App\Models\UsdtDepositAddress;
use App\Models\User;
use App\Services\Ledger\LedgerService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * USDT deposits: each customer gets a permanent TRON (TRC20) address, made by ZiiroPay, and
 * what arrives on it goes into their USDT balance.
 *
 * The provider's webhook carries no signature, so it is only a nudge. A deposit is credited only
 * once the TRON blockchain itself shows a confirmed transfer of real USDT (Tether's own contract,
 * not a look-alike token) to the customer's address. Anything that can't be confirmed that way,
 * or is unusually small or large, waits for a person.
 */
class UsdtDepositService
{
    public const OFF_CHAIN_REASON = 'Off-chain transfer inside ZiiroPay: confirm it in the ZiiroPay dashboard, then approve.';

    private string $publicKey;

    private string $mode;

    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly UserNotificationService $notifications,
    ) {
        $settings = \App\Models\ProviderSetting::resolve();
        $this->publicKey = trim((string) (
            config('services.ziiropay.public_key')
            ?: ($settings?->strowallet_public_key ?: config('services.strowallet.public_key', ''))
        ));
        // USDT can run live while cards are still tried in sandbox.
        $mode = strtolower(trim((string) (
            config('services.strowallet.usdt.mode')
            ?: ($settings?->strowallet_mode ?: config('services.ziiropay.mode', 'live'))
        )));
        $this->mode = in_array($mode, ['sandbox', 'test'], true) ? 'sandbox' : 'live';
    }

    public function isConfigured(): bool
    {
        return $this->publicKey !== '';
    }

    /**
     * The customer's address, made on first use and kept for good. One made while in sandbox is a
     * placeholder that can receive nothing, so once live it is replaced by a real one (the deposit
     * history stays with the customer). One StroWallet made before USDT moved to ZiiroPay gives way
     * to a ZiiroPay one, but is kept and still watched: money sent there later still arrives.
     */
    public function addressFor(User $user): UsdtDepositAddress
    {
        $existing = $this->currentAddress($user);
        if ($existing instanceof UsdtDepositAddress && ! $this->isPlaceholderNow($existing) && ! $this->isLegacyNow($existing)) {
            return $existing;
        }
        if (! $this->isConfigured()) {
            if ($existing instanceof UsdtDepositAddress && $this->isLegacyNow($existing)) {
                return $existing;
            }
            throw new RuntimeException('USDT deposits are not available right now.');
        }
        if ($existing instanceof UsdtDepositAddress && $this->isLegacyNow($existing)) {
            try {
                $fresh = $this->makeAddress($user, null);
            } catch (RuntimeException) {
                // The old address still receives: better shown than nothing at all.
                return $existing;
            }
            $existing->forceFill(['retired_at' => now()])->save();

            return $fresh;
        }

        return $this->makeAddress($user, $existing);
    }

    /** The address shown to the customer today, if they have one. */
    public function currentAddress(User $user): ?UsdtDepositAddress
    {
        return UsdtDepositAddress::query()->where('user_id', $user->id)->whereNull('retired_at')->latest('id')->first();
    }

    /** The newest address the customer no longer sees but may still have sent money to. */
    public function previousAddress(User $user): ?UsdtDepositAddress
    {
        return UsdtDepositAddress::query()->where('user_id', $user->id)->whereNotNull('retired_at')->latest('retired_at')->first();
    }

    /** Makes a ZiiroPay address, in place of a placeholder when there is one. */
    private function makeAddress(User $user, ?UsdtDepositAddress $replacing): UsdtDepositAddress
    {

        $token = Str::random(48);
        $addressEndpoint = (string) (config('services.strowallet.usdt.address_endpoint')
            ?: rtrim((string) config('services.ziiropay.base_url', 'https://ziiropay.com/api'), '/').'/generate-address');

        $params = [
            'public_key' => $this->publicKey,
            'label' => 'nyzen-user-'.$user->id.'-'.strtolower(Str::random(6)),
            'email' => (string) $user->email,
            'webhook_url' => rtrim((string) config('app.url'), '/').'/api/v1/webhooks/usdt/'.$token,
            'mode' => $this->mode,
        ];

        // ZiiroPay reads these from the query string (also sent in body for compatibility).
        $response = Http::timeout(30)->withoutRedirecting()->post(
            rtrim($addressEndpoint, '/').'?'.http_build_query($params),
            $params,
        );

        $address = trim((string) (
            $response->json('data.address')
            ?? $response->json('data.wallet_address')
            ?? $response->json('data.trc20_address')
            ?? $response->json('address')
            ?? $response->json('wallet_address')
            ?? (is_string($response->json('data')) ? $response->json('data') : '')
        ));

        // Live, only a real TRON address is ever shown: money sent anywhere else is lost.
        $usable = $address !== '' && ($this->mode !== 'live' || self::isTronAddress($address));
        if (! $response->successful() || ! $usable) {
            \Illuminate\Support\Facades\Log::error('ZiiroPay generate-address failed', [
                'user_id' => $user->id,
                'email' => $user->email,
                'endpoint' => $addressEndpoint,
                'mode' => $this->mode,
                'status' => $response->status(),
                'response_body' => $response->body(),
                'parsed_address' => $address,
                'usable' => $usable,
            ]);

            $errorMsg = (string) ($response->json('message') ?? $response->json('error') ?? '');
            throw new RuntimeException($errorMsg !== '' ? "USDT address error from provider: {$errorMsg}" : 'We couldn’t make your USDT address just now. Try again in a moment.');
        }

        $fields = [
            'network' => 'TRC20',
            'provider' => UsdtDepositAddress::PROVIDER_ZIIROPAY,
            'address' => $address,
            'mode' => $this->mode,
            'webhook_token_hash' => hash('sha256', $token),
            'last_checked_at' => null,
        ];
        if ($replacing instanceof UsdtDepositAddress) {
            $replacing->update($fields);

            return $replacing->fresh() ?? $replacing;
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

    /** A real StroWallet-made address, due to be replaced by a ZiiroPay one once live. */
    private function isLegacyNow(UsdtDepositAddress $address): bool
    {
        return $this->mode === 'live'
            && $address->provider === UsdtDepositAddress::PROVIDER_STROWALLET
            && $address->mode === 'live'
            && self::isTronAddress($address->address);
    }

    /**
     * Whether ZiiroPay holds enough for every customer's USDT: the sum of all USDT balances
     * against its USD balance (its API reports no separate USDT balance), plus the deposits
     * still waiting for a person.
     *
     * @return array{owed: float, provider_usd: float|null, short_by: float, held_count: int, held_amount: float, ok: bool}
     */
    public function reconcile(): array
    {
        $owedMinor = (int) LedgerAccount::query()
            ->where('purpose', LedgerService::PURPOSE_WALLET)
            ->where('currency', 'USDT')
            ->sum('balance_minor');
        $owed = round($owedMinor / 100, 2);

        $provider = null;
        try {
            $response = Http::timeout(30)->get(rtrim((string) config('services.ziiropay.base_url'), '/').'/wallet/balance/USD', ['public_key' => $this->publicKey]);
            if ($response->successful() && is_numeric($response->json('balance'))) {
                $provider = round((float) $response->json('balance'), 2);
            }
        } catch (\Throwable) {
            // Reported as unknown below.
        }

        $held = UsdtDeposit::query()->where('status', UsdtDeposit::HELD);
        $shortBy = $provider === null ? 0.0 : round(max($owed - $provider, 0), 2);

        return [
            'owed' => $owed,
            'provider_usd' => $provider,
            'short_by' => $shortBy,
            'held_count' => (clone $held)->count(),
            'held_amount' => round((float) (clone $held)->sum('amount'), 2),
            'ok' => $provider !== null && $shortBy <= 0,
        ];
    }

    /** The address a webhook's secret token belongs to, if any. */
    public function addressForToken(string $token): ?UsdtDepositAddress
    {
        return UsdtDepositAddress::query()->where('webhook_token_hash', hash('sha256', $token))->first();
    }

    /**
     * Reads what the TRON blockchain shows has arrived on the address and settles every confirmed
     * USDT transfer not seen before. Returns the deposits it settled.
     *
     * @return list<UsdtDeposit>
     */
    public function sync(UsdtDepositAddress $address): array
    {
        $address->forceFill(['last_checked_at' => now()])->save();
        // A sandbox address is a placeholder no chain knows.
        if (! self::isTronAddress($address->address)) {
            return [];
        }

        $transfers = $this->confirmedOnChain($address);
        if ($address->provider === UsdtDepositAddress::PROVIDER_STROWALLET) {
            $transfers = [...$transfers, ...$this->offChainAtStrowallet($address)];
        }

        $settled = [];
        foreach ($transfers as $transfer) {
            $deposit = $this->settle($address, $transfer);
            if ($deposit instanceof UsdtDeposit) {
                $settled[] = $deposit;
            }
        }

        return $settled;
    }

    private function tronApiKey(): string
    {
        $settings = \App\Models\ProviderSetting::resolve();

        return trim((string) ($settings?->trongrid_api_key ?: config('services.tron.api_key', '')));
    }

    private function tronApiUrl(): string
    {
        $settings = \App\Models\ProviderSetting::resolve();

        return trim((string) ($settings?->trongrid_api_url ?: config('services.tron.api_url', 'https://api.trongrid.io')));
    }

    private function tronUsdtContract(): string
    {
        $settings = \App\Models\ProviderSetting::resolve();

        return trim((string) ($settings?->tron_usdt_contract ?: config('services.tron.usdt_contract', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t')));
    }

    /**
     * @return list<array{hash: string, amount: float, raw: array<string, mixed>}>
     */
    private function confirmedOnChain(UsdtDepositAddress $address): array
    {
        $request = Http::timeout(30)->acceptJson();
        $apiKey = $this->tronApiKey();
        if ($apiKey !== '') {
            $request = $request->withHeaders(['TRON-PRO-API-KEY' => $apiKey]);
        }
        try {
            $response = $request->get(
                rtrim($this->tronApiUrl(), '/').'/v1/accounts/'.$address->address.'/transactions/trc20',
                ['only_to' => 'true', 'only_confirmed' => 'true', 'limit' => 50, 'contract_address' => $this->tronUsdtContract()],
            );
        } catch (\Throwable) {
            return [];
        }

        return $response->successful() ? $this->onChainTransfers((array) $response->json(), $address->address) : [];
    }

    /**
     * Off-chain transfers into an address StroWallet made, as StroWallet's own history (read with
     * our StroWallet key) reports them. The chain never sees these, so StroWallet is the only one
     * that can confirm them; on-chain ones are left to the chain itself.
     *
     * @return list<array{hash: string, amount: float, raw: array<string, mixed>}>
     */
    private function offChainAtStrowallet(UsdtDepositAddress $address): array
    {
        $key = trim((string) config('services.strowallet.public_key', ''));
        if ($key === '') {
            return [];
        }
        try {
            $response = Http::timeout(30)->acceptJson()->get(
                (string) config('services.strowallet.usdt.history_endpoint'),
                ['address' => $address->address, 'public_key' => $key],
            );
        } catch (\Throwable) {
            return [];
        }

        return $response->successful() ? $this->strowalletOffChainTransfers((array) $response->json()) : [];
    }

    /**
     * StroWallet's history entries that are finished, incoming, off-chain transfers. Anything
     * unclear (no hash, no amount, outgoing, not finished) is left out and waits for a person.
     *
     * @param  array<mixed>  $payload
     * @return list<array{hash: string, amount: float, raw: array<string, mixed>}>
     */
    public function strowalletOffChainTransfers(array $payload): array
    {
        $rows = $payload['transactions'] ?? $payload['data'] ?? [];
        $out = [];
        foreach ((array) $rows as $row) {
            if (! is_array($row)) {
                continue;
            }
            $hash = trim((string) ($row['hash'] ?? $row['tx_hash'] ?? $row['txid'] ?? ''));
            $amount = $row['amount'] ?? null;
            $direction = strtolower((string) ($row['type'] ?? $row['action'] ?? ''));
            $status = strtolower((string) ($row['status'] ?? 'success'));
            $offChain = strtolower((string) ($row['channel'] ?? '')) === 'offchain' || str_starts_with(strtolower($hash), 'offchain-');
            if ($hash === '' || ! $offChain || ! is_numeric($amount) || (float) $amount <= 0
                || ! (str_contains($direction, 'credit') || str_contains($direction, 'receive') || str_contains($direction, 'deposit'))
                || ! in_array($status, ['success', 'successful', 'completed', 'confirmed'], true)) {
                continue;
            }
            $out[] = ['hash' => $hash, 'amount' => round((float) $amount, 6), 'raw' => $row];
        }

        return $out;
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

        // A transfer from another ZiiroPay or StroWallet customer never touches the chain, so
        // nothing on chain can confirm it: a person checks it in the ZiiroPay dashboard.
        $offChain = strtolower((string) ($payload['channel'] ?? '')) === 'offchain'
            || str_starts_with(strtolower($hash), 'offchain-');

        $rawAmount = $payload['amount'] ?? null;
        $amount = is_numeric($rawAmount) ? (float) $rawAmount : (isset($payload['centAmount']) && is_numeric($payload['centAmount']) ? (float) $payload['centAmount'] / 100 : 0.0);

        return UsdtDeposit::query()->create([
            'user_id' => $address->user_id,
            'usdt_deposit_address_id' => $address->id,
            'tx_hash' => $hash,
            'amount' => $amount,
            'status' => UsdtDeposit::HELD,
            'hold_reason' => $offChain
                ? self::OFF_CHAIN_REASON
                : 'Reported by webhook but not found on the TRON blockchain.',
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
            $waitingForProof = str_contains((string) $existing->hold_reason, 'not found on the TRON blockchain')
                || $existing->hold_reason === self::OFF_CHAIN_REASON;
            if ($existing->status === UsdtDeposit::HELD && $waitingForProof) {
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
     * The confirmed USDT transfers into the address, from TronGrid's TRC20 history. Only Tether's
     * own contract counts (anyone can mint a token called "USDT"), only transfers to this address,
     * and amounts are read with the token's own decimals.
     *
     * @param  array<mixed>  $payload
     * @return list<array{hash: string, amount: float, raw: array<string, mixed>}>
     */
    public function onChainTransfers(array $payload, string $address): array
    {
        $contract = $this->tronUsdtContract();
        $out = [];
        foreach ((array) ($payload['data'] ?? []) as $row) {
            if (! is_array($row)) {
                continue;
            }
            $hash = trim((string) ($row['transaction_id'] ?? ''));
            $token = (array) ($row['token_info'] ?? []);
            $decimals = (int) ($token['decimals'] ?? 6);
            $raw = (string) ($row['value'] ?? '0');
            if ($hash === ''
                || (string) ($row['to'] ?? '') !== $address
                || (string) ($token['address'] ?? '') !== $contract
                || strtolower((string) ($row['type'] ?? 'transfer')) !== 'transfer'
                || ! ctype_digit($raw)) {
                continue;
            }
            $amount = round((float) $raw / (10 ** $decimals), 6);
            if ($amount <= 0) {
                continue;
            }
            $out[] = ['hash' => $hash, 'amount' => $amount, 'raw' => $row];
        }

        return $out;
    }
}
