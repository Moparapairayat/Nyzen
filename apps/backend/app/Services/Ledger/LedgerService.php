<?php

namespace App\Services\Ledger;

use App\Models\JournalEntry;
use App\Models\LedgerAccount;
use App\Models\Posting;
use App\Models\User;
use App\Support\Money\CurrencyMismatchException;
use App\Support\Money\IsoCurrencies;
use App\Support\Money\Money;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use LogicException;

/**
 * The only way money moves.
 *
 * Every movement is a journal entry whose legs balance per currency. The
 * affected accounts are locked in a fixed order for the length of the database
 * transaction, so two requests can never spend the same balance twice, and an
 * idempotency key makes a retried request return the original entry instead
 * of posting again.
 */
class LedgerService
{
    public const PURPOSE_WALLET = 'wallet';

    public const PURPOSE_OPENING_BALANCE = 'opening_balance';

    public const PURPOSE_FEES = 'fees';

    public const PURPOSE_FX_POSITION = 'fx_position';

    public const PURPOSE_FX_REVENUE = 'fx_revenue';

    public const PURPOSE_PROVIDER_FLOAT = 'provider_float';

    public const PURPOSE_SUSPENSE = 'suspense';

    /** What NyZen owes a provider for bills, top-ups, wallet and bank payouts it has taken payment for. */
    public const PURPOSE_PROVIDER_PAYABLE = 'provider_payable';

    /** Money moved onto cards, held with the card issuer. */
    public const PURPOSE_CARD_FLOAT = 'card_float';

    /** Money between two NyZen users; both sides post together, so it always returns to zero. */
    public const PURPOSE_P2P_TRANSIT = 'p2p_transit';

    /** Cashback and rewards NyZen pays out of its own pocket. */
    public const PURPOSE_REWARDS_EXPENSE = 'rewards_expense';

    /** Other side of wallet movements whose flow has not yet been given its own accounts. */
    public const PURPOSE_CLEARING = 'clearing';

    /** A user's wallet in one currency. Created on first use. */
    public function userWallet(User $user, string $currency): LedgerAccount
    {
        $code = IsoCurrencies::normalize($currency);
        IsoCurrencies::exponent($code);

        return $this->findOrCreate("user:{$user->id}:{$code}", [
            'kind' => LedgerAccount::KIND_USER,
            'purpose' => self::PURPOSE_WALLET,
            'user_id' => $user->id,
            'currency' => $code,
            // What NyZen owes the customer: credits increase it.
            'normal_balance' => Posting::CREDIT,
            'allow_negative' => false,
        ]);
    }

    /** A platform account, e.g. collected fees in USD. */
    public function system(string $purpose, string $currency): LedgerAccount
    {
        $code = IsoCurrencies::normalize($currency);
        IsoCurrencies::exponent($code);

        return $this->findOrCreate("system:{$purpose}:{$code}", [
            'kind' => LedgerAccount::KIND_SYSTEM,
            'purpose' => $purpose,
            'user_id' => null,
            'currency' => $code,
            'normal_balance' => in_array($purpose, [
                self::PURPOSE_FX_POSITION,
                self::PURPOSE_PROVIDER_FLOAT,
                self::PURPOSE_SUSPENSE,
                self::PURPOSE_CLEARING,
                self::PURPOSE_CARD_FLOAT,
                self::PURPOSE_P2P_TRANSIT,
                self::PURPOSE_REWARDS_EXPENSE,
            ], true)
                ? Posting::DEBIT
                : Posting::CREDIT,
            // Internal accounts carry positions in either direction; they are
            // watched by reconciliation rather than blocked.
            'allow_negative' => true,
        ]);
    }

    /**
     * @param  list<Leg>  $legs
     * @param  array<string, mixed>  $meta
     */
    public function post(
        string $type,
        array $legs,
        ?User $user = null,
        ?string $idempotencyKey = null,
        ?string $description = null,
        array $meta = [],
    ): JournalEntry {
        if ($idempotencyKey !== null) {
            $existing = JournalEntry::query()->where('idempotency_key', $idempotencyKey)->first();
            if ($existing instanceof JournalEntry) {
                return $this->replay($existing, $type, $user);
            }
        }

        $this->assertBalanced($legs);

        try {
            return DB::transaction(function () use ($type, $legs, $user, $idempotencyKey, $description, $meta): JournalEntry {
                $accountIds = array_values(array_unique(array_map(fn (Leg $leg): int => $leg->account->id, $legs)));
                sort($accountIds);

                // A fixed lock order means two entries touching the same
                // accounts queue behind each other instead of deadlocking.
                $accounts = LedgerAccount::query()
                    ->whereIn('id', $accountIds)
                    ->orderBy('id')
                    ->lockForUpdate()
                    ->get()
                    ->keyBy('id');

                /** @var array<int, int> $deltas */
                $deltas = [];
                foreach ($legs as $leg) {
                    /** @var LedgerAccount $account */
                    $account = $accounts[$leg->account->id];
                    if ($leg->amount->currency() !== $account->currency) {
                        throw new CurrencyMismatchException($account->currency, $leg->amount->currency());
                    }
                    $sign = $leg->direction === $account->normal_balance ? 1 : -1;
                    $deltas[$account->id] = ($deltas[$account->id] ?? 0) + $sign * $leg->amount->minor();
                }

                foreach ($deltas as $accountId => $delta) {
                    /** @var LedgerAccount $account */
                    $account = $accounts[$accountId];
                    if (! $account->allow_negative && $account->balance_minor + $delta < 0) {
                        throw new InsufficientFundsException(
                            $account,
                            Money::ofMinor($account->balance_minor, $account->currency),
                            Money::ofMinor(-$delta, $account->currency),
                        );
                    }
                }

                $entry = JournalEntry::query()->create([
                    'reference' => 'JE'.Str::upper((string) Str::ulid()),
                    'type' => $type,
                    'idempotency_key' => $idempotencyKey,
                    'user_id' => $user?->id,
                    'description' => $description,
                    'meta' => $meta === [] ? null : $meta,
                    'posted_at' => now(),
                ]);

                foreach ($legs as $leg) {
                    Posting::query()->create([
                        'journal_entry_id' => $entry->id,
                        'ledger_account_id' => $leg->account->id,
                        'currency' => $leg->amount->currency(),
                        'direction' => $leg->direction,
                        'amount_minor' => $leg->amount->minor(),
                    ]);
                }

                foreach ($deltas as $accountId => $delta) {
                    /** @var LedgerAccount $account */
                    $account = $accounts[$accountId];
                    $account->balance_minor += $delta;
                    $account->save();
                }

                return $entry;
            });
        } catch (UniqueConstraintViolationException $exception) {
            // Two identical requests raced past the lookup above; the loser
            // returns the winner's entry.
            if ($idempotencyKey !== null) {
                $existing = JournalEntry::query()->where('idempotency_key', $idempotencyKey)->first();
                if ($existing instanceof JournalEntry) {
                    return $this->replay($existing, $type, $user);
                }
            }

            throw $exception;
        }
    }

    /** The balance recomputed from postings; reconciliation compares it with the cache. */
    public function derivedBalance(LedgerAccount $account): Money
    {
        $totals = Posting::query()
            ->where('ledger_account_id', $account->id)
            ->selectRaw('direction, SUM(amount_minor) as total')
            ->groupBy('direction')
            ->pluck('total', 'direction');

        $debits = (int) ($totals[Posting::DEBIT] ?? 0);
        $credits = (int) ($totals[Posting::CREDIT] ?? 0);
        $minor = $account->normal_balance === Posting::CREDIT ? $credits - $debits : $debits - $credits;

        return Money::ofMinor($minor, $account->currency);
    }

    /**
     * @param  list<Leg>  $legs
     */
    private function assertBalanced(array $legs): void
    {
        if (count($legs) < 2) {
            throw new UnbalancedEntryException('A journal entry needs at least two legs.');
        }

        /** @var array<string, int> $net */
        $net = [];
        foreach ($legs as $leg) {
            $currency = $leg->amount->currency();
            $signed = $leg->direction === Posting::DEBIT ? $leg->amount->minor() : -$leg->amount->minor();
            $net[$currency] = ($net[$currency] ?? 0) + $signed;
        }

        foreach ($net as $currency => $difference) {
            if ($difference !== 0) {
                throw new UnbalancedEntryException("Debits and credits differ by {$difference} minor units of {$currency}.");
            }
        }
    }

    private function replay(JournalEntry $existing, string $type, ?User $user): JournalEntry
    {
        if ($existing->type !== $type || $existing->user_id !== $user?->id) {
            throw new LogicException('This idempotency key was already used for a different operation.');
        }

        return $existing;
    }

    /**
     * @param  array<model-property<LedgerAccount>, mixed>  $attributes
     */
    private function findOrCreate(string $code, array $attributes): LedgerAccount
    {
        $account = LedgerAccount::query()->where('code', $code)->first();
        if ($account instanceof LedgerAccount) {
            return $account;
        }

        try {
            return LedgerAccount::query()->create(['code' => $code, ...$attributes]);
        } catch (UniqueConstraintViolationException) {
            return LedgerAccount::query()->where('code', $code)->firstOrFail();
        }
    }
}
