<?php

namespace App\Filament\Resources\Coupons\Pages;

use App\Filament\Resources\Coupons\CouponResource;
use App\Support\AdminAudit;
use Filament\Resources\Pages\CreateRecord;

class CreateCoupon extends CreateRecord
{
    protected static string $resource = CouponResource::class;

    protected function afterCreate(): void
    {
        AdminAudit::record('coupon.add', 'Added coupon #'.$this->getRecord()->getKey(), $this->getRecord());
    }
}
