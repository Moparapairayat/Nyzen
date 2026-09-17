<?php

namespace App\Observers;

use App\Services\FinancialAuditService;
use Illuminate\Database\Eloquent\Model;

class FinancialAuditObserver
{
    public function __construct(
        private readonly FinancialAuditService $audits,
    ) {}

    public function created(Model $model): void
    {
        $this->audits->record($model, 'created');
    }

    public function updated(Model $model): void
    {
        $this->audits->record($model, 'updated');
    }

    public function deleted(Model $model): void
    {
        $this->audits->record($model, 'deleted');
    }
}
