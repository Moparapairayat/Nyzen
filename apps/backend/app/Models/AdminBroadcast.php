<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * An announcement sent to customers from the admin panel.
 *
 * @property int $id
 * @property string $audience
 * @property string $title
 * @property string $message
 * @property int $recipients
 */
class AdminBroadcast extends Model
{
    public const AUDIENCES = [
        'everyone' => 'Every customer',
        'verified' => 'Customers with a verified identity',
        'unverified' => 'Customers not verified yet',
        'card_holders' => 'Customers with a card',
    ];

    protected $fillable = ['admin_id', 'audience', 'title', 'message', 'recipients', 'finished_at'];

    protected function casts(): array
    {
        return ['finished_at' => 'datetime', 'recipients' => 'integer'];
    }

    /** @return BelongsTo<Admin, $this> */
    public function admin(): BelongsTo
    {
        return $this->belongsTo(Admin::class);
    }

    /**
     * The active customers an audience reaches.
     *
     * @return Builder<User>
     */
    public static function audienceQuery(string $audience): Builder
    {
        $approved = fn (Builder $query) => $query->whereIn('status', ['approved', 'verified', 'success']);

        return User::query()
            ->where('account_status', 'active')
            ->when($audience === 'verified', fn (Builder $query) => $query->whereHas('kycSubmissions', $approved))
            ->when($audience === 'unverified', fn (Builder $query) => $query->whereDoesntHave('kycSubmissions', $approved))
            ->when($audience === 'card_holders', fn (Builder $query) => $query->whereHas('virtualCards', fn (Builder $cards) => $cards->whereNotIn('status', ['failed', 'canceled', 'cancelled'])));
    }
}
