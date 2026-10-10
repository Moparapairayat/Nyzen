<?php

namespace App\Services\Fx;

use App\Contracts\FxRateProvider;
use App\Models\FxQuote;
use App\Models\User;
use App\Services\Ledger\InsufficientFundsException;
use App\Services\Ledger\LedgerService;
use App\Services\Ledger\Leg;
use App\Services\WalletCurrencyService;
use App\Services\WalletFlowService;
use App\Support\Money\Money;
use App\Support\Money\RoundingMode;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;

/**
 * Converting money between a user's own currency balances.
 *
 * A quote fixes the exact amounts at the mid-market rate less NyZen's spread
 * and holds them briefly. Converting a quote posts one balanced journal entry:
 * the source currency moves into NyZen's FX position, the target currency
 * comes out of it, and the spread is booked as FX revenue.
 */
class FxService
{
    public function __construct(
        private readonly FxRateProvider $rates,
        private readonly LedgerService $ledger,
        private readonly WalletFlowService $wallets,
        private readonly WalletCurrencyService $currencies,
    ) {}

    public function quote(User $user, string $fromCurrency, string $toCurrency, string $amount): FxQuote
    {
        $from = strtoupper(trim($fromCurrency));
        $to = strtoupper(trim($toCurrency));

        if (! $this->currencies->isSupportedWalletCurrency($from) || ! $this->currencies->isSupportedWalletCurrency($to)) {
            throw ValidationException::withMessages(['to_currency' => ['This currency is not available for conversion.']]);
        }
        if ($from === $to) {
            throw ValidationException::withMessages(['to_currency' => ['Choose two different currencies.']]);
        }

        try {
            $sell = Money::of($amount, $from);
        } catch (InvalidArgumentException) {
            throw ValidationException::withMessages(['amount' => ["Enter a valid amount in {$from}."]]);
        }

        $minAmounts = (array) config('fx.min_amounts', []);
        $configuredMin = $minAmounts[$from] ?? config('fx.min_amount', '0.10');
        $minimum = Money::of((string) $configuredMin, $from);
        if ($sell->compare($minimum) < 0) {
            throw ValidationException::withMessages(['amount' => ["The smallest amount you can convert is {$minimum->toDecimal()} {$from}."]]);
        }

        $midRate = $this->rates->midRate($from, $to);
        $spreadPercent = (string) config('fx.spread_percent', '0.50');

        // The customer never receives more than the quoted rate allows, and
        // the margin is never rounded in the customer's favour into a loss.
        $atMid = $sell->convert($to, $midRate, RoundingMode::Down);
        $spread = $atMid->percentage($spreadPercent, RoundingMode::Up);
        $buy = $atMid->minus($spread);

        if (! $buy->isPositive()) {
            throw ValidationException::withMessages(['amount' => ['This amount is too small to convert.']]);
        }

        return FxQuote::query()->create([
            'uuid' => (string) Str::uuid(),
            'user_id' => $user->id,
            'from_currency' => $from,
            'to_currency' => $to,
            'sell_minor' => $sell->minor(),
            'buy_minor' => $buy->minor(),
            'spread_minor' => $spread->minor(),
            'mid_rate' => $midRate,
            'customer_rate' => bcdiv($buy->toDecimal(), $sell->toDecimal(), 8),
            'spread_percent' => $spreadPercent,
            'status' => FxQuote::STATUS_OPEN,
            'expires_at' => now()->addSeconds((int) config('fx.quote_ttl_seconds', 30)),
        ]);
    }

    /**
     * Convert at a quote. Converting the same quote again returns it unchanged,
     * so a retried request never converts twice.
     */
    public function convert(User $user, string $quoteId): FxQuote
    {
        return DB::transaction(function () use ($user, $quoteId): FxQuote {
            $quote = FxQuote::query()->where('uuid', $quoteId)->lockForUpdate()->first();

            if (! $quote instanceof FxQuote || $quote->user_id !== $user->id) {
                throw ValidationException::withMessages(['quote_id' => ['This quote was not found.']]);
            }
            if ($quote->status === FxQuote::STATUS_CONVERTED) {
                return $quote;
            }
            if ($quote->isExpired()) {
                throw ValidationException::withMessages(['quote_id' => ['This rate has expired. Get a new rate and try again.']]);
            }

            $sell = $quote->sell();
            $buy = $quote->buy();
            $spread = $quote->spread();

            $legs = [
                Leg::debit($this->wallets->openedLedgerWallet($user, $quote->from_currency), $sell),
                Leg::credit($this->ledger->system(LedgerService::PURPOSE_FX_POSITION, $quote->from_currency), $sell),
                Leg::debit($this->ledger->system(LedgerService::PURPOSE_FX_POSITION, $quote->to_currency), $buy->plus($spread)),
                Leg::credit($this->wallets->openedLedgerWallet($user, $quote->to_currency), $buy),
            ];
            if ($spread->isPositive()) {
                $legs[] = Leg::credit($this->ledger->system(LedgerService::PURPOSE_FX_REVENUE, $quote->to_currency), $spread);
            }

            try {
                $entry = $this->ledger->post(
                    'fx_conversion',
                    $legs,
                    $user,
                    "fx-conversion:{$quote->uuid}",
                    "Converted {$sell->currency()} to {$buy->currency()}",
                    [
                        'fx_quote' => $quote->uuid,
                        'mid_rate' => $quote->mid_rate,
                        'customer_rate' => $quote->customer_rate,
                        'spread_percent' => $quote->spread_percent,
                    ],
                );
            } catch (InsufficientFundsException) {
                throw ValidationException::withMessages(['amount' => ["You don't have enough {$sell->currency()} for this conversion."]]);
            }

            $meta = [
                'fx_quote' => $quote->uuid,
                'from_currency' => $sell->currency(),
                'to_currency' => $buy->currency(),
                'sell_amount' => $sell->toDecimal(),
                'buy_amount' => $buy->toDecimal(),
                'rate' => $quote->customer_rate,
            ];
            $this->wallets->logPostedMovement($user, $entry, 'currency_convert', 'debit', $sell, "Converted to {$buy->currency()}", $meta);
            $this->wallets->logPostedMovement($user, $entry, 'currency_convert', 'credit', $buy, "Converted from {$sell->currency()}", $meta);

            $quote->forceFill([
                'status' => FxQuote::STATUS_CONVERTED,
                'journal_entry_id' => $entry->id,
                'converted_at' => now(),
            ])->save();

            return $quote;
        });
    }

    /**
     * Indicative rates from one currency to every other, including the spread.
     *
     * @return list<array{currency: string, mid_rate: string, rate: string}>
     */
    public function ratesFrom(string $base): array
    {
        $from = strtoupper(trim($base));
        $keep = bcsub('100', (string) config('fx.spread_percent', '0.50'), 8);

        $rows = [];
        foreach ($this->currencies->supportedWalletCodes() as $code) {
            if ($code === $from) {
                continue;
            }
            $mid = $this->rates->midRate($from, $code);
            $rows[] = [
                'currency' => $code,
                'mid_rate' => $mid,
                'rate' => bcdiv(bcmul($mid, $keep, 10), '100', 8),
            ];
        }

        return $rows;
    }
}
