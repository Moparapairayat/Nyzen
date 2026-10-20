<?php

namespace App\Services;

use App\Models\Country;
use App\Models\LedgerAccount;
use App\Models\UsdtDeposit;
use App\Models\UsdtDepositAddress;
use App\Models\User;
use App\Models\ZiiropaySubaccount;
use App\Services\Ledger\LedgerService;
use App\Support\UsdtNetworks;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use RuntimeException;

/**
 * USDT deposits: each customer gets a permanent address on each network offered (TRON, BNB Smart
 * Chain, Solana, ...), made by ZiiroPay inside a sub-account of their own, and what arrives on any
 * of them goes into their one USDT balance.
 *
 * ZiiroPay's webhook carries no signature, so it is only a nudge. A deposit is credited once
 * ZiiroPay's own history of the sub-account (read with our key) shows it completed, on-chain or
 * off-chain alike. Anything that can't be confirmed, or is unusually small or large, waits for
 * a person.
 */
class UsdtDepositService
{
    /** Held because the webhook came before ZiiroPay's history listed it; settled once it does. */
    public const NOT_IN_HISTORY_REASON = 'Reported by webhook but not in ZiiroPay’s history yet.';

    private string $publicKey;

    private string $mode;

    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly UserNotificationService $notifications,
    ) {
        $this->publicKey = trim((string) config('services.ziiropay.public_key', ''));
        // USDT can run live while cards are still tried in sandbox; unset, it follows ZIIROPAY_MODE.
        $mode = strtolower(trim((string) (
            config('services.usdt.mode') ?: config('services.ziiropay.mode', 'live')
        )));
        $this->mode = in_array($mode, ['sandbox', 'test'], true) ? 'sandbox' : 'live';
    }

    public function isConfigured(): bool
    {
        return $this->publicKey !== '';
    }

    /**
     * The customer's address on a network, made the first time they open it and kept for good.
     * One made in sandbox is a placeholder that can receive nothing, so once live it is replaced
     * by a real one in place (the deposit history stays with the customer).
     */
    public function addressFor(User $user, string $network = UsdtNetworks::DEFAULT): UsdtDepositAddress
    {
        $network = strtoupper(trim($network));
        if (! UsdtNetworks::isEnabled($network)) {
            throw new RuntimeException('USDT can’t be received on that network.');
        }
        $existing = $this->currentAddress($user, $network);
        if ($existing instanceof UsdtDepositAddress && ! $this->isPlaceholderNow($existing)) {
            return $existing;
        }
        if (! $this->isConfigured()) {
            throw new RuntimeException('USDT deposits are not available right now.');
        }

        return $this->makeAddress($user, $network, $existing);
    }

    /** The balance the customer's USDT goes to: USDT, or USD one to one. */
    public function creditCurrencyFor(User $user): string
    {
        $currency = (string) ZiiropaySubaccount::query()->where('user_id', $user->id)->where('mode', $this->mode)->value('credit_currency');

        return in_array($currency, ZiiropaySubaccount::CREDIT_CURRENCIES, true) ? $currency : 'USDT';
    }

    /**
     * Where USDT arriving from now on goes. Applies to every network's address, since they all
     * belong to the one sub-account.
     */
    public function setCreditCurrency(User $user, string $currency): string
    {
        $currency = strtoupper(trim($currency));
        if (! in_array($currency, ZiiropaySubaccount::CREDIT_CURRENCIES, true)) {
            throw new RuntimeException('USDT can be added to your USDT or USD balance.');
        }
        $this->subAccountFor($user);
        ZiiropaySubaccount::query()->where('user_id', $user->id)->where('mode', $this->mode)->update(['credit_currency' => $currency]);

        return $currency;
    }

    /**
     * The addresses the customer already has and can receive on now, one per network offered, so
     * the app can list them before one is opened.
     *
     * @return array<string, string>
     */
    public function readyAddresses(User $user): array
    {
        $ready = [];
        foreach (UsdtNetworks::enabled() as $network) {
            $address = $this->currentAddress($user, $network);
            if ($address instanceof UsdtDepositAddress && ! $this->isPlaceholderNow($address)) {
                $ready[$network] = $address->address;
            }
        }

        return $ready;
    }

    /** The customer's address on a network, if they have one. */
    public function currentAddress(User $user, string $network = UsdtNetworks::DEFAULT): ?UsdtDepositAddress
    {
        return UsdtDepositAddress::query()->where('user_id', $user->id)->where('network', strtoupper($network))->latest('id')->first();
    }

    /** Makes a ZiiroPay address in the customer's sub-account, in place of a placeholder when there is one. */
    private function makeAddress(User $user, string $network, ?UsdtDepositAddress $replacing): UsdtDepositAddress
    {
        $subId = $this->subAccountFor($user);
        $address = $this->addressIn($subId, $network, $user);

        // Live, only a real address on the network is ever shown: money sent anywhere else is lost.
        if ($address === '' || ($this->mode === 'live' && ! UsdtNetworks::isAddress($network, $address))) {
            Log::error('ZiiroPay gave no usable USDT address', ['user_id' => $user->id, 'mode' => $this->mode, 'network' => $network, 'address' => $address]);

            throw new RuntimeException('We couldn’t make your USDT address just now. Try again in a moment.');
        }

        $fields = [
            'network' => $network,
            'sub_id' => $subId,
            'address' => $address,
            'mode' => $this->mode,
            'last_checked_at' => null,
        ];
        if ($replacing instanceof UsdtDepositAddress) {
            $replacing->update($fields);

            return $replacing->fresh() ?? $replacing;
        }

        return UsdtDepositAddress::query()->create(['user_id' => $user->id] + $fields);
    }

    /** The customer's ZiiroPay sub-account in this mode, made the first time it is needed. */
    private function subAccountFor(User $user): string
    {
        $existing = (string) ZiiropaySubaccount::query()->where('user_id', $user->id)->where('mode', $this->mode)->value('sub_id');
        if ($existing !== '') {
            return $existing;
        }

        $response = $this->ziiroCall('POST', 'CreateSubAcct', $this->subAccountProfile($user), 'open a USDT account', $user);
        $subId = trim((string) data_get($response, 'data.sub_id', ''));
        if ($subId === '') {
            Log::error('ZiiroPay opened a sub-account but sent no sub_id', ['user_id' => $user->id, 'mode' => $this->mode]);

            throw new RuntimeException('We couldn’t make your USDT address just now. Try again in a moment.');
        }
        ZiiropaySubaccount::query()->create(['user_id' => $user->id, 'mode' => $this->mode, 'sub_id' => $subId]);

        return $subId;
    }

    /**
     * Who the sub-account belongs to, as ZiiroPay asks for it. Every field is required, so a
     * missing state, city or street falls back to the next broader place we know.
     *
     * @return array<string, string>
     */
    private function subAccountProfile(User $user): array
    {
        $countryCode = strtoupper(trim((string) $user->country_code));
        $country = $countryCode !== '' ? Country::query()->whereRaw('UPPER(code) = ?', [$countryCode])->first() : null;
        $countryName = trim((string) ($country->name ?? '')) ?: ($countryCode !== '' ? $countryCode : 'Bangladesh');

        $name = preg_split('/\s+/', trim((string) $user->name)) ?: [];
        $first = trim((string) $user->firstname) ?: (string) ($name[0] ?? 'NyZen');
        $last = trim((string) $user->lastname) ?: (count($name) > 1 ? implode(' ', array_slice($name, 1)) : $first);

        $phone = preg_replace('/\D+/', '', (string) $user->phone) ?? '';
        $dialDigits = ltrim((string) ($country->dial_code ?? ''), '+');
        if ($dialDigits !== '' && $phone !== '' && ! str_starts_with($phone, $dialDigits)) {
            $phone = $dialDigits.ltrim($phone, '0');
        }

        $city = trim((string) $user->city) ?: trim((string) $user->state) ?: $countryName;
        $state = trim((string) $user->state) ?: $city;

        return [
            'firstname' => $first,
            'lastname' => $last,
            'email' => strtolower(trim((string) $user->email)),
            'phone' => $phone,
            'country' => $countryName,
            'state' => $state,
            'city' => $city,
            'address' => trim((string) $user->address) ?: $city,
        ];
    }

    /** The sub-account's USDT address on a network: the one it already has, or a new one. */
    private function addressIn(string $subId, string $network, User $user): string
    {
        $chain = UsdtNetworks::chain($network);
        // A first try that timed out may have made it already: asking again would make a second.
        try {
            foreach ((array) data_get($this->subAccount($subId), 'data.addresses', []) as $row) {
                if (is_array($row) && strtoupper((string) ($row['token'] ?? '')) === 'USDT'
                    && strtolower((string) ($row['chain'] ?? '')) === $chain && trim((string) ($row['address'] ?? '')) !== '') {
                    return trim((string) $row['address']);
                }
            }
        } catch (RuntimeException) {
            // Asked for below instead.
        }

        $response = $this->ziiroCall('POST', 'GenerateCoins', ['sub_id' => $subId, 'token' => 'USDT', 'chain' => $chain], 'make a USDT address', $user);

        return trim((string) data_get($response, 'data.address', ''));
    }

    /**
     * The sub-account as ZiiroPay has it: its addresses and balances.
     *
     * @return array<string, mixed>
     */
    private function subAccount(string $subId): array
    {
        return $this->ziiroCall('GET', 'Getsubdetails', ['sub_id' => $subId], 'read the USDT account');
    }

    /**
     * One call to ZiiroPay's coin API, with our key and the mode (which it accepts as sandbox or
     * live). A refusal or an unreadable answer is thrown; what is logged leaves the customer's
     * details out.
     *
     * @param  array<string, mixed>  $params
     * @return array<string, mixed>
     */
    private function ziiroCall(string $method, string $path, array $params, string $operation, ?User $user = null): array
    {
        if (! $this->isConfigured()) {
            throw new RuntimeException('USDT deposits are not available right now.');
        }
        $url = rtrim((string) config('services.ziiropay.base_url', 'https://ziiropay.com/api'), '/').'/'.$path;
        $params = ['public_key' => $this->publicKey, 'mode' => $this->mode] + $params;
        $request = Http::timeout(30)->acceptJson()->asJson()->withoutRedirecting();

        try {
            $response = $method === 'GET' ? $request->get($url, $params) : $request->post($url, $params);
        } catch (\Throwable $e) {
            throw new RuntimeException("ZiiroPay could not be reached to {$operation}.", 0, $e);
        }

        $payload = $response->json();
        if (! $response->successful() || ! is_array($payload) || ($payload['success'] ?? true) === false) {
            $message = is_array($payload) ? $payload['message'] ?? '' : '';
            $message = is_array($message) ? implode(' ', array_map('strval', Arr::flatten($message))) : (string) $message;
            Log::error("ZiiroPay could not {$operation}", ['user_id' => $user?->id, 'path' => $path, 'mode' => $this->mode, 'status' => $response->status(), 'message' => mb_substr($message, 0, 300)]);

            throw new RuntimeException('We couldn’t make your USDT address just now. Try again in a moment.');
        }

        return $payload;
    }

    /** Made for another mode, or (live) not a real address on its network: it can receive nothing here. */
    private function isPlaceholderNow(UsdtDepositAddress $address): bool
    {
        return $address->sub_id === null
            || $address->mode !== $this->mode
            || ($this->mode === 'live' && ! UsdtNetworks::isAddress($address->network, $address->address));
    }

    /**
     * Whether ZiiroPay holds enough for what customers own because of USDT: every USDT balance,
     * plus the USDT deposits that were added to USD balances (that USDT stays in the
     * sub-accounts too), against what the sub-accounts hold at ZiiroPay. Deposits still waiting
     * for a person are counted apart. The sub-accounts are only counted when every one of them
     * could be read.
     *
     * @return array{owed: float, owed_usdt: float, owed_usd_from_usdt: float, provider_usdt: float|null, short_by: float, held_count: int, held_amount: float, ok: bool}
     */
    public function reconcile(): array
    {
        $owedMinor = (int) LedgerAccount::query()
            ->where('purpose', LedgerService::PURPOSE_WALLET)
            ->where('currency', 'USDT')
            ->sum('balance_minor');
        $owedUsdt = round($owedMinor / 100, 2);
        // USDT that arrived and was added as USD, one to one, with the deposit fee kept by us.
        $owedUsd = round((float) UsdtDeposit::query()
            ->where('status', UsdtDeposit::CREDITED)
            ->where('credited_currency', 'USD')
            ->sum('credited_amount'), 2);
        $owed = round($owedUsdt + $owedUsd, 2);

        $provider = 0.0;
        foreach (ZiiropaySubaccount::query()->where('mode', $this->mode)->pluck('sub_id') as $subId) {
            try {
                $balance = data_get($this->subAccount((string) $subId), 'data.usdt_balance');
            } catch (RuntimeException) {
                $balance = null;
            }
            if (! is_numeric($balance)) {
                $provider = null;
                break;
            }
            $provider += (float) $balance;
        }
        $provider = $provider === null ? null : round($provider, 2);

        $held = UsdtDeposit::query()->where('status', UsdtDeposit::HELD);
        $shortBy = $provider === null ? 0.0 : round(max($owed - $provider, 0), 2);

        return [
            'owed' => $owed,
            'owed_usdt' => $owedUsdt,
            'owed_usd_from_usdt' => $owedUsd,
            'provider_usdt' => $provider,
            'short_by' => $shortBy,
            'held_count' => (clone $held)->count(),
            'held_amount' => round((float) (clone $held)->sum('amount'), 2),
            'ok' => $provider !== null && $shortBy <= 0,
        ];
    }

    /**
     * A coin event from ZiiroPay's dashboard webhook: matched to the customer by the address the
     * money arrived on, then treated as a nudge to read the history.
     *
     * @param  array<string, mixed>  $payload
     */
    public function handleZiiroPayWebhook(array $payload): ?UsdtDeposit
    {
        $wallet = trim((string) ($payload['address'] ?? ''));
        if ($wallet === '') {
            return null;
        }
        $address = UsdtDepositAddress::query()->where('address', $wallet)->whereNotNull('sub_id')->first();

        return $address instanceof UsdtDepositAddress ? $this->handleWebhook($address, $payload) : null;
    }

    /**
     * Looks for what has arrived in the address's sub-account, on any of its networks, and settles
     * every confirmed USDT credit not seen before. Returns the deposits it settled.
     *
     * @return list<UsdtDeposit>
     */
    public function sync(UsdtDepositAddress $address): array
    {
        $address->forceFill(['last_checked_at' => now()])->save();
        if ($address->sub_id === null) {
            return [];
        }

        // One history covers the whole sub-account, so each credit goes with the address of the
        // network it came in on (or this one, for a network the customer has no address on).
        $byNetwork = UsdtDepositAddress::query()
            ->where('user_id', $address->user_id)
            ->where('sub_id', $address->sub_id)
            ->get()
            ->keyBy('network');

        $settled = [];
        foreach ($this->confirmedAtZiiroPay($address) as $transfer) {
            $deposit = $this->settle($byNetwork->get((string) $transfer['network']) ?? $address, $transfer);
            if ($deposit instanceof UsdtDeposit) {
                $settled[] = $deposit;
            }
        }

        return $settled;
    }

    /**
     * The completed USDT credits in the address's ZiiroPay sub-account, as ZiiroPay's own history
     * (read with our key) lists them. On-chain and off-chain alike: either way the money is now
     * held at ZiiroPay for us.
     *
     * @return list<array{hash: string, amount: float, network: string|null, raw: array<string, mixed>}>
     */
    private function confirmedAtZiiroPay(UsdtDepositAddress $address): array
    {
        try {
            $payload = $this->ziiroCall('GET', 'GetSubHistory', ['sub_id' => (string) $address->sub_id], 'read USDT history');
        } catch (RuntimeException) {
            return [];
        }

        return $this->subAccountCredits($payload);
    }

    /**
     * Sub-account history entries that are finished USDT credits. The deposit is known by the hash
     * ZiiroPay quotes in its details (the same one its webhook carries), or else its own reference.
     * Anything unclear (outgoing, unfinished, another token, no amount) is left out. The network
     * is read from the details ("Received USDT on SOLANA").
     *
     * @param  array<mixed>  $payload
     * @return list<array{hash: string, amount: float, network: string|null, raw: array<string, mixed>}>
     */
    public function subAccountCredits(array $payload): array
    {
        $out = [];
        foreach ((array) ($payload['data'] ?? []) as $row) {
            if (! is_array($row)) {
                continue;
            }
            $details = (string) ($row['details'] ?? '');
            $amount = $row['amount'] ?? null;
            if (strtolower((string) ($row['trx_type'] ?? '')) !== 'credit'
                || ! in_array(strtolower((string) ($row['status'] ?? '')), ['completed', 'complete', 'success', 'successful'], true)
                || ! preg_match('/\bUSDT\b/i', $details)
                || ! is_numeric($amount) || (float) $amount <= 0) {
                continue;
            }
            $hash = preg_match('/Hash:\s*([A-Za-z0-9_\-]+)/i', $details, $m) ? $m[1] : trim((string) ($row['trx'] ?? ''));
            if ($hash === '') {
                continue;
            }
            $network = preg_match('/\bon\s+([A-Za-z0-9_\- ]+?)(?:[.,]|\s+Hash:|$)/i', $details, $n) ? UsdtNetworks::forChain($n[1]) : null;
            $out[] = ['hash' => $hash, 'amount' => round((float) $amount, 6), 'network' => $network, 'raw' => $row];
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

        // Told about money the history doesn't show (yet): it waits, nothing is credited, and the
        // next look at the history settles it once ZiiroPay lists it.
        $incoming = strtolower((string) ($payload['type'] ?? '')) === 'credit'
            || str_contains(strtolower((string) ($payload['event'] ?? '')), 'receiv')
            || str_contains(strtolower((string) ($payload['event'] ?? '')), 'deposit');
        if (! $incoming) {
            return null;
        }

        $rawAmount = $payload['amount'] ?? null;
        $amount = is_numeric($rawAmount) ? (float) $rawAmount : (isset($payload['centAmount']) && is_numeric($payload['centAmount']) ? (float) $payload['centAmount'] / 100 : 0.0);

        return UsdtDeposit::query()->create([
            'user_id' => $address->user_id,
            'usdt_deposit_address_id' => $address->id,
            'tx_hash' => $hash,
            'amount' => $amount,
            'status' => UsdtDeposit::HELD,
            'hold_reason' => self::NOT_IN_HISTORY_REASON,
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
     * @param  array{hash: string, amount: float, network: string|null, raw: array<string, mixed>}  $transfer
     */
    private function settle(UsdtDepositAddress $address, array $transfer): ?UsdtDeposit
    {
        $existing = UsdtDeposit::query()->where('tx_hash', $transfer['hash'])->first();
        // Held earlier because the history didn't show it yet: now it does.
        if ($existing instanceof UsdtDeposit) {
            if ($existing->status === UsdtDeposit::HELD && $existing->hold_reason === self::NOT_IN_HISTORY_REASON) {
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
        $min = (float) config('services.usdt.min_deposit', 5);
        $reviewAbove = (float) config('services.usdt.review_above', 2000);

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
        $address = UsdtDepositAddress::query()->find($deposit->usdt_deposit_address_id);
        $network = (string) ($address->network ?? UsdtNetworks::DEFAULT);
        // Added to the balance the customer chose: USDT, or USD one to one (USDT is pinned to the
        // dollar). The choice as it stands now, when the money is in.
        $currency = (string) ZiiropaySubaccount::query()->where('sub_id', (string) ($address->sub_id ?? ''))->value('credit_currency');
        $currency = in_array($currency, ZiiropaySubaccount::CREDIT_CURRENCIES, true) ? $currency : 'USDT';
        // Our deposit fee, a fixed part plus a share, is there to pass on ZiiroPay's. Should
        // ZiiroPay take more on this deposit (its history lists the fee with each credit), the
        // sub-account received less, so at least that much comes off: the customer is never
        // credited more than arrived.
        $ourFee = (float) config('services.usdt.fee_fixed', 0.2) + $amount * (float) config('services.usdt.fee_percent', 1.5) / 100;
        $ziiroFee = $this->ziiroPayFee($deposit);
        $fee = min($amount, round(max($ourFee, $ziiroFee), 2));
        $credited = round($amount - $fee, 2);

        DB::transaction(function () use ($deposit, $user, $fee, $credited, $network, $currency): void {
            $locked = UsdtDeposit::query()->whereKey($deposit->id)->lockForUpdate()->firstOrFail();
            if ($locked->status === UsdtDeposit::CREDITED) {
                return;
            }
            // A credit's fee argument means a fee handed back, so the deposit fee stays on the
            // deposit record and only what the customer receives is booked here.
            $tx = $this->walletFlow->record(
                $user,
                $this->walletFlow->walletFor($user, $currency),
                'add_money',
                'credit',
                $credited,
                0,
                $credited,
                $currency === 'USDT' ? 'USDT deposit' : 'USDT deposit, added as USD',
                [
                    'method_code' => 'USDT_TRC20',
                    'network' => $network,
                    'tx_hash' => $locked->tx_hash,
                    'source_currency' => 'USDT',
                    'rate' => 1,
                    'counterparty' => ['type' => 'SYSTEM', 'name' => 'USDT ('.UsdtNetworks::label($network).')'],
                ],
                idempotencyKey: 'usdt:'.$locked->tx_hash,
            );
            $locked->update([
                'status' => UsdtDeposit::CREDITED,
                'fee' => $fee,
                'credited_amount' => $credited,
                'credited_currency' => $currency,
                'hold_reason' => null,
                'transaction_ref' => $tx->tx_ref,
                'credited_at' => now(),
            ]);
        });

        $fresh = $deposit->fresh() ?? $deposit;
        if ($fresh->status === UsdtDeposit::CREDITED) {
            $this->tell($fresh, 'USDT deposit received', $fresh->credited_currency === 'USD'
                ? sprintf('%.2f USDT arrived: $%.2f is in your USD balance.', $amount, (float) $fresh->credited_amount)
                : sprintf('%.2f USDT is in your wallet.', (float) $fresh->credited_amount));
        }

        return $fresh;
    }

    /** What ZiiroPay itself took from this deposit, as its sub-account history lists it. */
    private function ziiroPayFee(UsdtDeposit $deposit): float
    {
        $fee = data_get($deposit->provider_payload, 'history.fee');

        return is_numeric($fee) ? max((float) $fee, 0.0) : 0.0;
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
}
