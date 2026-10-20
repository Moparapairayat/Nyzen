<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * A customer's card KYC at ZiiroPay: the few questions answered once, and where ZiiroPay's check
 * of them stands. A reloadable card is ordered with the customer id ZiiroPay gives back.
 *
 * @property int $id
 * @property int $user_id
 * @property string $customer_email
 * @property string|null $customer_id
 * @property string $mode
 * @property string $status
 * @property string|null $last_error
 * @property string|null $occupation
 * @property string|null $employment_status
 * @property string|null $account_purpose
 * @property int|null $annual_income
 * @property int|null $monthly_volume
 * @property string|null $place_of_birth
 * @property string|null $kyc_reference
 * @property \Illuminate\Support\Carbon|null $kyc_checked_at
 */
class Cardholder extends Model
{
    /** Approved by ZiiroPay: cards can be ordered. */
    public const REGISTERED = 'registered';

    public const FAILED = 'failed';

    /** Sent to the card partner, waiting for its decision. */
    public const PENDING = 'pending';

    public const REJECTED = 'rejected';

    /** The questions answered, not yet sent. */
    public const ANSWERED = 'answered';

    protected $fillable = [
        'user_id', 'customer_email', 'customer_id', 'mode', 'status', 'last_error',
        'occupation', 'employment_status', 'account_purpose', 'annual_income', 'monthly_volume', 'place_of_birth',
        'kyc_reference', 'kyc_checked_at',
    ];

    protected function casts(): array
    {
        return ['annual_income' => 'integer', 'monthly_volume' => 'integer', 'kyc_checked_at' => 'datetime'];
    }

    public function hasProfileAnswers(): bool
    {
        foreach (['occupation', 'employment_status', 'account_purpose', 'annual_income', 'monthly_volume', 'place_of_birth'] as $field) {
            if ($this->{$field} === null || $this->{$field} === '') {
                return false;
            }
        }

        return true;
    }
}
