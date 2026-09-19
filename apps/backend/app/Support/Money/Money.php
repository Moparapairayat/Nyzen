<?php

namespace App\Support\Money;

use InvalidArgumentException;
use JsonSerializable;

/**
 * An exact amount of one currency, held as integer minor units.
 *
 * There is deliberately no float path in or out: amounts are built from
 * integers or decimal strings and leave as integers or decimal strings. FX and
 * percentages use bcmath with an explicit rounding mode.
 */
final class Money implements JsonSerializable
{
    /** Working precision for rates and intermediate products. */
    private const SCALE = 12;

    private function __construct(
        private readonly int $minor,
        private readonly string $currency,
    ) {}

    public static function ofMinor(int $minor, string $currency): self
    {
        $code = IsoCurrencies::normalize($currency);
        IsoCurrencies::exponent($code);

        return new self($minor, $code);
    }

    /**
     * Parse a decimal amount such as "12.50". More decimal places than the
     * currency has is an error, not something to round away silently.
     */
    public static function of(string|int $amount, string $currency): self
    {
        $code = IsoCurrencies::normalize($currency);
        $exponent = IsoCurrencies::exponent($code);
        $value = trim((string) $amount);

        if (! preg_match('/^(-)?(\d+)(?:\.(\d+))?$/', $value, $parts)) {
            throw new InvalidArgumentException("Invalid money amount [{$value}].");
        }

        $fraction = $parts[3] ?? '';
        if (strlen(rtrim($fraction, '0')) > $exponent) {
            throw new InvalidArgumentException("{$code} has {$exponent} decimal places; got [{$value}].");
        }

        $digits = $parts[2].str_pad(substr($fraction, 0, $exponent), $exponent, '0');
        $minor = self::toInt(($parts[1] === '-' ? '-' : '').ltrim($digits, '0'));

        return new self($minor, $code);
    }

    public static function zero(string $currency): self
    {
        return self::ofMinor(0, $currency);
    }

    public function minor(): int
    {
        return $this->minor;
    }

    public function currency(): string
    {
        return $this->currency;
    }

    public function exponent(): int
    {
        return IsoCurrencies::exponent($this->currency);
    }

    /** "12.50" for USD, "1250" for JPY, "12.500" for KWD. */
    public function toDecimal(): string
    {
        $exponent = $this->exponent();
        $digits = (string) abs($this->minor);
        $sign = $this->minor < 0 ? '-' : '';

        if ($exponent === 0) {
            return $sign.$digits;
        }

        $digits = str_pad($digits, $exponent + 1, '0', STR_PAD_LEFT);

        return $sign.substr($digits, 0, -$exponent).'.'.substr($digits, -$exponent);
    }

    public function plus(self $other): self
    {
        $this->assertSameCurrency($other);

        return new self($this->minor + $other->minor, $this->currency);
    }

    public function minus(self $other): self
    {
        $this->assertSameCurrency($other);

        return new self($this->minor - $other->minor, $this->currency);
    }

    public function negated(): self
    {
        return new self(-$this->minor, $this->currency);
    }

    public function absolute(): self
    {
        return new self(abs($this->minor), $this->currency);
    }

    public function isZero(): bool
    {
        return $this->minor === 0;
    }

    public function isPositive(): bool
    {
        return $this->minor > 0;
    }

    public function isNegative(): bool
    {
        return $this->minor < 0;
    }

    public function compare(self $other): int
    {
        $this->assertSameCurrency($other);

        return $this->minor <=> $other->minor;
    }

    public function equals(self $other): bool
    {
        return $this->currency === $other->currency && $this->minor === $other->minor;
    }

    /**
     * A share of this amount, e.g. a 1.5% fee: percentage("1.5", RoundingMode::Up).
     */
    public function percentage(string $percent, RoundingMode $rounding): self
    {
        self::assertDecimal($percent);
        $product = bcdiv(bcmul((string) $this->minor, $percent, self::SCALE), '100', self::SCALE);

        return new self(self::round($product, $rounding), $this->currency);
    }

    /**
     * Convert at a rate expressed as "units of the target per one unit of this
     * currency", e.g. USD→BDT at "121.6".
     */
    public function convert(string $currency, string $rate, RoundingMode $rounding): self
    {
        self::assertDecimal($rate);
        if (bccomp($rate, '0', self::SCALE) <= 0) {
            throw new InvalidArgumentException('An exchange rate must be positive.');
        }

        $target = IsoCurrencies::normalize($currency);
        $shift = IsoCurrencies::exponent($target) - $this->exponent();
        $product = bcmul((string) $this->minor, $rate, self::SCALE);
        $product = $shift >= 0
            ? bcmul($product, bcpow('10', (string) $shift), self::SCALE)
            : bcdiv($product, bcpow('10', (string) -$shift), self::SCALE);

        return new self(self::round($product, $rounding), $target);
    }

    /**
     * @return array{amount: string, minor: int, currency: string}
     */
    public function jsonSerialize(): array
    {
        return [
            'amount' => $this->toDecimal(),
            'minor' => $this->minor,
            'currency' => $this->currency,
        ];
    }

    private function assertSameCurrency(self $other): void
    {
        if ($other->currency !== $this->currency) {
            throw new CurrencyMismatchException($this->currency, $other->currency);
        }
    }

    private static function assertDecimal(string $value): void
    {
        if (! preg_match('/^-?\d+(\.\d+)?$/', $value)) {
            throw new InvalidArgumentException("Invalid decimal [{$value}].");
        }
    }

    /** Round a bcmath decimal string to a whole number of minor units. */
    private static function round(string $value, RoundingMode $mode): int
    {
        $negative = str_starts_with($value, '-');
        $absolute = ltrim($value, '-');
        $whole = bcadd($absolute, '0', 0);
        $fraction = bcsub($absolute, $whole, self::SCALE);
        $hasFraction = bccomp($fraction, '0', self::SCALE) > 0;

        $roundAway = match ($mode) {
            RoundingMode::Down => false,
            RoundingMode::Up => $hasFraction,
            RoundingMode::HalfUp => bccomp($fraction, '0.5', self::SCALE) >= 0,
        };
        if ($roundAway) {
            $whole = bcadd($whole, '1', 0);
        }

        return self::toInt(($negative && $whole !== '0' ? '-' : '').$whole);
    }

    private static function toInt(string $digits): int
    {
        $digits = $digits === '' || $digits === '-' ? '0' : $digits;
        if (bccomp(ltrim($digits, '-'), (string) PHP_INT_MAX, 0) > 0) {
            throw new InvalidArgumentException('Amount is too large.');
        }

        return (int) $digits;
    }
}
