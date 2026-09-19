<?php

namespace App\Models;

use App\Support\Money\Money;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property string $uuid
 * @property int $user_id
 * @property string $from_currency
 * @property string $to_currency
 * @property int $sell_minor
 * @property int $buy_minor
 * @property int $spread_minor
 * @property string $mid_rate
 * @property string $customer_rate
 * @property string $spread_percent
 * @property string $status
 * @property Carbon $expires_at
 * @property int|null $journal_entry_id
 * @property Carbon|null $converted_at
 */
class FxQuote extends Model
{
    public const STATUS_OPEN = 'open';

    public const STATUS_CONVERTED = 'converted';

    protected $fillable = [
        'uuid',
        'user_id',
        'from_currency',
        'to_currency',
        'sell_minor',
        'buy_minor',
        'spread_minor',
        'mid_rate',
        'customer_rate',
        'spread_percent',
        'status',
        'expires_at',
        'journal_entry_id',
        'converted_at',
    ];

    protected function casts(): array
    {
        return [
            'sell_minor' => 'integer',
            'buy_minor' => 'integer',
            'spread_minor' => 'integer',
            'expires_at' => 'datetime',
            'converted_at' => 'datetime',
        ];
    }

    /** What leaves the source wallet. */
    public function sell(): Money
    {
        return Money::ofMinor($this->sell_minor, $this->from_currency);
    }

    /** What arrives in the target wallet. */
    public function buy(): Money
    {
        return Money::ofMinor($this->buy_minor, $this->to_currency);
    }

    /** NyZen's margin, in the target currency. */
    public function spread(): Money
    {
        return Money::ofMinor($this->spread_minor, $this->to_currency);
    }

    public function isExpired(): bool
    {
        return $this->expires_at->isPast();
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function journalEntry(): BelongsTo
    {
        return $this->belongsTo(JournalEntry::class);
    }
}
