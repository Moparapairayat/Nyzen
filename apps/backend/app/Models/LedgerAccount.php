<?php

namespace App\Models;

use App\Support\Money\Money;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property int $id
 * @property string $code
 * @property string $kind
 * @property string $purpose
 * @property int|null $user_id
 * @property string $currency
 * @property string $normal_balance
 * @property bool $allow_negative
 * @property int $balance_minor
 */
class LedgerAccount extends Model
{
    public const KIND_USER = 'user';

    public const KIND_SYSTEM = 'system';

    protected $fillable = [
        'code',
        'kind',
        'purpose',
        'user_id',
        'currency',
        'normal_balance',
        'allow_negative',
        'balance_minor',
    ];

    protected function casts(): array
    {
        return [
            'allow_negative' => 'boolean',
            'balance_minor' => 'integer',
        ];
    }

    public function balance(): Money
    {
        return Money::ofMinor($this->balance_minor, $this->currency);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function postings(): HasMany
    {
        return $this->hasMany(Posting::class);
    }
}
