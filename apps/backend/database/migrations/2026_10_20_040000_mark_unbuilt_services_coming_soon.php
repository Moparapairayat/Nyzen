<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/*
 * Loan, Investment, Microfinance, Savings, Donation and Gift Card have no screens yet: in the
 * saved home settings they were "live", so the app listed them as if they opened. They are
 * "soon" now, and the admin panel shows them so.
 */
return new class extends Migration
{
    private const UNBUILT = ['LoanScreen', 'InvestmentScreen', 'MicroFinanceScreen', 'SavingsScreen', 'DonationScreen', 'GiftScreen'];

    public function up(): void
    {
        $this->mark('soon', 'live');
    }

    public function down(): void
    {
        $this->mark('live', 'soon');
    }

    private function mark(string $to, string $from): void
    {
        if (! Schema::hasTable('home_screen_settings')) {
            return;
        }
        foreach (DB::table('home_screen_settings')->get(['id', 'services']) as $row) {
            $services = json_decode((string) $row->services, true);
            if (! is_array($services)) {
                continue;
            }
            $changed = false;
            foreach ($services as $index => $service) {
                if (is_array($service) && in_array($service['screen'] ?? null, self::UNBUILT, true) && ($service['state'] ?? 'live') === $from) {
                    $services[$index]['state'] = $to;
                    $changed = true;
                }
            }
            if ($changed) {
                DB::table('home_screen_settings')->where('id', $row->id)->update(['services' => json_encode(array_values($services))]);
            }
        }
    }
};
