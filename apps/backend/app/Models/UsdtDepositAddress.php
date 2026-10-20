<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * A customer's address for one coin (USDT or USDC) on one network, made by ZiiroPay in the
 * customer's own sub-account.
 *
 * @property int $id
 * @property int $user_id
 * @property string $network
 * @property string $coin
 * @property string|null $sub_id
 * @property string $address
 * @property string $mode
 * @property \Illuminate\Support\Carbon|null $last_checked_at
 * @property \Illuminate\Support\Carbon|null $last_viewed_at
 */
class UsdtDepositAddress extends Model
{
    protected $fillable = ['user_id', 'network', 'coin', 'sub_id', 'address', 'mode', 'last_checked_at', 'last_viewed_at'];

    protected function casts(): array
    {
        return ['last_checked_at' => 'datetime', 'last_viewed_at' => 'datetime'];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return HasMany<UsdtDeposit, $this> */
    public function deposits(): HasMany
    {
        return $this->hasMany(UsdtDeposit::class);
    }
}
