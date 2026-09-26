<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * @property int $id
 * @property string $topic
 * @property string|null $name
 * @property string $email
 * @property string $message
 * @property \Illuminate\Support\Carbon|null $handled_at
 */
class ContactMessage extends Model
{
    public const TOPICS = ['general', 'account', 'business', 'press', 'security'];

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'handled_at' => 'datetime',
        ];
    }
}
