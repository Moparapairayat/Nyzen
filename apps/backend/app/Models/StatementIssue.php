<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property int $id
 * @property string $statement_no
 * @property int $user_id
 * @property string $currency
 * @property \Illuminate\Support\Carbon $period_start
 * @property \Illuminate\Support\Carbon $period_end
 * @property string $opening_balance
 * @property string $closing_balance
 * @property string $money_in
 * @property string $money_out
 * @property int $transaction_count
 * @property string $seal
 * @property \Illuminate\Support\Carbon|null $created_at
 */
class StatementIssue extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'period_start' => 'date',
            'period_end' => 'date',
            'opening_balance' => 'decimal:2',
            'closing_balance' => 'decimal:2',
            'money_in' => 'decimal:2',
            'money_out' => 'decimal:2',
        ];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** A keyed signature over the figures: only NyZen's server can make one that checks out. */
    public static function sealFor(string $statementNo, int $userId, string $currency, string $start, string $end, array $figures): string
    {
        $payload = implode('|', [$statementNo, $userId, strtoupper($currency), $start, $end, ...array_map(
            static fn ($value) => number_format((float) $value, 2, '.', ''),
            $figures,
        )]);

        return strtoupper(substr(hash_hmac('sha256', $payload, (string) config('app.key')), 0, 20));
    }
}
