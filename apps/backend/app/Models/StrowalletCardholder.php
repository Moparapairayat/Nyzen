<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * @property int $id
 * @property int $user_id
 * @property string $customer_email
 * @property string|null $card_user_id
 * @property string|null $customer_id
 * @property string $mode
 * @property string $status
 * @property string|null $last_error
 */
class StrowalletCardholder extends Model
{
    public const REGISTERED = 'registered';

    public const FAILED = 'failed';

    protected $fillable = ['user_id', 'customer_email', 'card_user_id', 'customer_id', 'mode', 'status', 'last_error'];
}
