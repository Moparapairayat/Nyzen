<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property int $id
 * @property int $user_id
 * @property string $network
 * @property string $provider
 * @property string $address
 * @property string $mode
 * @property string $webhook_token_hash
 * @property \Illuminate\Support\Carbon|null $last_checked_at
 * @property \Illuminate\Support\Carbon|null $last_viewed_at
 * @property \Illuminate\Support\Carbon|null $retired_at
 */
class UsdtDepositAddress extends Model
{
    protected $fillable = ['user_id', 'network', 'provider', 'address', 'mode', 'webhook_token_hash', 'last_checked_at', 'last_viewed_at', 'retired_at'];

    protected $hidden = ['webhook_token_hash'];

    protected function casts(): array
    {
        return ['last_checked_at' => 'datetime', 'last_viewed_at' => 'datetime', 'retired_at' => 'datetime'];
    }

    public const PROVIDER_ZIIROPAY = 'ziiropay';

    /** Made by StroWallet before USDT addresses moved to ZiiroPay; still watched, no longer shown. */
    public const PROVIDER_STROWALLET = 'strowallet';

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
