<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A customer waiting for the physical card.
 *
 * @property int $id
 * @property int $user_id
 * @property string|null $city
 * @property string|null $country_code
 * @property \Illuminate\Support\Carbon|null $created_at
 */
class PhysicalCardWaitlistEntry extends Model
{
    protected $table = 'physical_card_waitlist';

    protected $fillable = ['user_id', 'city', 'country_code'];

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** Place in line: everyone who joined before, plus one. */
    public function position(): int
    {
        return static::query()->where('id', '<=', $this->id)->count();
    }
}
