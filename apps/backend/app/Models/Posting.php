<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One side of a journal entry. Postings are append-only.
 *
 * @property int $id
 * @property int $journal_entry_id
 * @property int $ledger_account_id
 * @property string $currency
 * @property string $direction
 * @property int $amount_minor
 */
class Posting extends Model
{
    public const DEBIT = 'debit';

    public const CREDIT = 'credit';

    public const UPDATED_AT = null;

    protected $fillable = [
        'journal_entry_id',
        'ledger_account_id',
        'currency',
        'direction',
        'amount_minor',
    ];

    protected function casts(): array
    {
        return [
            'amount_minor' => 'integer',
        ];
    }

    public function entry(): BelongsTo
    {
        return $this->belongsTo(JournalEntry::class, 'journal_entry_id');
    }

    public function account(): BelongsTo
    {
        return $this->belongsTo(LedgerAccount::class, 'ledger_account_id');
    }
}
