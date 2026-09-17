<?php

namespace Database\Seeders;

use App\Models\AppModuleSetting;
use App\Models\HomeScreenSetting;
use App\Models\ProviderSetting;
use App\Models\RegistrationSuccessSetting;
use App\Models\TransactionPinPolicy;
use App\Models\UsernamePolicy;
use Illuminate\Database\Seeder;

class BackendDefaultsSeeder extends Seeder
{
    /**
     * Seed backend-required default rows so the API can boot without an admin panel.
     */
    public function run(): void
    {
        AppModuleSetting::current();
        HomeScreenSetting::current();
        ProviderSetting::current();
        RegistrationSuccessSetting::current();
        UsernamePolicy::current();
        TransactionPinPolicy::current();
    }
}
