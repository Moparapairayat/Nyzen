<?php

namespace App\Filament\Resources\Coupons\Pages;

use App\Filament\Resources\Coupons\CouponResource;
use App\Support\AdminAudit;
use Filament\Resources\Pages\EditRecord;

class EditCoupon extends EditRecord
{
    protected static string $resource = CouponResource::class;

    protected function afterSave(): void
    {
        AdminAudit::record('coupon.edit', 'Changed coupon #'.$this->getRecord()->getKey(), $this->getRecord());
    }
}
