<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * Someone waiting for NyZen to launch. Their place in line is the order they joined, moved up
 * a set number of places for every friend who joined with their referral code.
 */
class WaitlistEntry extends Model
{
    /** Places a single referral moves someone up the line. */
    public const PLACES_PER_REFERRAL = 10;

    /** The first people to join are founding members and keep a perk for life. */
    public const FOUNDING_SPOTS = 1000;

    protected $fillable = [
        'email',
        'name',
        'referral_code',
        'referred_by',
        'referrals_count',
        'source',
        'ip',
    ];

    protected $casts = [
        'referrals_count' => 'integer',
    ];

    /** Which number this person joined as, before any referrals. */
    public function joinedAs(): int
    {
        return static::query()->where('id', '<=', $this->id)->count();
    }

    /**
     * Where this person stands: the order they joined, less the places their referrals earned,
     * never ahead of first.
     */
    public function position(?int $joinedAs = null): int
    {
        $joinedAs ??= $this->joinedAs();

        return max(1, $joinedAs - $this->referrals_count * self::PLACES_PER_REFERRAL);
    }

    /** Only the first name is ever shown publicly, for example to a friend opening an invite. */
    public function firstName(): ?string
    {
        $first = trim(strtok((string) $this->name, ' ') ?: '');

        return $first === '' ? null : mb_substr($first, 0, 24);
    }
}
