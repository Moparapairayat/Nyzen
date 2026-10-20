<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A customer's sub-account at ZiiroPay, which holds their USDT addresses. One per mode. USDT
 * arriving on it is added to the balance credit_currency names: USDT, or USD one to one.
 *
 * @property int $id
 * @property int $user_id
 * @property string $mode
 * @property string $sub_id
 * @property string $credit_currency
 */
class ZiiropaySubaccount extends Model
{
    /** The balances USDT can be added to. */
    public const CREDIT_CURRENCIES = ['USDT', 'USD'];

    protected $fillable = ['user_id', 'mode', 'sub_id', 'credit_currency'];

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
