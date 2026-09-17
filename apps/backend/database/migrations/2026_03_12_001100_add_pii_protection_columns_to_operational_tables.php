<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $this->addPhoneColumns('cash_out_requests', 'agent_identifier');
        $this->addPhoneColumns('mfs_transfers', 'recipient_mobile');
        $this->addIdentifierColumns('bill_payments', 'account_number');
        $this->addEmailColumns('gift_card_orders', 'recipient_email');
        $this->addPhoneColumns('airtime_topups', 'recipient_mobile');
        $this->addIdentifierColumns('education_fee_payments', 'student_identifier');
        $this->addIdentifierColumns('microfinance_payments', 'member_identifier');
        $this->addPhoneColumns('microfinance_payments', 'registered_mobile');
        $this->addEmailColumns('donation_payments', 'donor_email');
    }

    public function down(): void
    {
        $this->dropPhoneColumns('cash_out_requests', 'agent_identifier');
        $this->dropPhoneColumns('mfs_transfers', 'recipient_mobile');
        $this->dropIdentifierColumns('bill_payments', 'account_number');
        $this->dropEmailColumns('gift_card_orders', 'recipient_email');
        $this->dropPhoneColumns('airtime_topups', 'recipient_mobile');
        $this->dropIdentifierColumns('education_fee_payments', 'student_identifier');
        $this->dropIdentifierColumns('microfinance_payments', 'member_identifier');
        $this->dropPhoneColumns('microfinance_payments', 'registered_mobile');
        $this->dropEmailColumns('donation_payments', 'donor_email');
    }

    private function addPhoneColumns(string $tableName, string $base): void
    {
        if (! Schema::hasTable($tableName)) {
            return;
        }

        Schema::table($tableName, function (Blueprint $table) use ($tableName, $base) {
            if (! Schema::hasColumn($tableName, "{$base}_encrypted")) {
                $table->text("{$base}_encrypted")->nullable()->after($base);
            }
            if (! Schema::hasColumn($tableName, "{$base}_hash")) {
                $table->string("{$base}_hash", 64)->nullable()->after("{$base}_encrypted");
                $table->index(["{$base}_hash"], "{$tableName}_{$base}_hash_idx");
            }
            if (! Schema::hasColumn($tableName, "{$base}_last4")) {
                $table->string("{$base}_last4", 4)->nullable()->after("{$base}_hash");
                $table->index(["{$base}_last4"], "{$tableName}_{$base}_last4_idx");
            }
        });
    }

    private function addIdentifierColumns(string $tableName, string $base): void
    {
        if (! Schema::hasTable($tableName)) {
            return;
        }

        Schema::table($tableName, function (Blueprint $table) use ($tableName, $base) {
            if (! Schema::hasColumn($tableName, "{$base}_encrypted")) {
                $table->text("{$base}_encrypted")->nullable()->after($base);
            }
            if (! Schema::hasColumn($tableName, "{$base}_hash")) {
                $table->string("{$base}_hash", 64)->nullable()->after("{$base}_encrypted");
                $table->index(["{$base}_hash"], "{$tableName}_{$base}_hash_idx");
            }
            if (! Schema::hasColumn($tableName, "{$base}_last4")) {
                $table->string("{$base}_last4", 4)->nullable()->after("{$base}_hash");
                $table->index(["{$base}_last4"], "{$tableName}_{$base}_last4_idx");
            }
        });
    }

    private function addEmailColumns(string $tableName, string $base): void
    {
        if (! Schema::hasTable($tableName)) {
            return;
        }

        Schema::table($tableName, function (Blueprint $table) use ($tableName, $base) {
            if (! Schema::hasColumn($tableName, "{$base}_encrypted")) {
                $table->text("{$base}_encrypted")->nullable()->after($base);
            }
            if (! Schema::hasColumn($tableName, "{$base}_hash")) {
                $table->string("{$base}_hash", 64)->nullable()->after("{$base}_encrypted");
                $table->index(["{$base}_hash"], "{$tableName}_{$base}_hash_idx");
            }
            if (! Schema::hasColumn($tableName, "{$base}_masked")) {
                $table->string("{$base}_masked")->nullable()->after("{$base}_hash");
            }
        });
    }

    private function dropPhoneColumns(string $tableName, string $base): void
    {
        if (! Schema::hasTable($tableName)) {
            return;
        }

        Schema::table($tableName, function (Blueprint $table) use ($tableName, $base) {
            $table->dropIndex("{$tableName}_{$base}_hash_idx");
            $table->dropIndex("{$tableName}_{$base}_last4_idx");
            $table->dropColumn(["{$base}_encrypted", "{$base}_hash", "{$base}_last4"]);
        });
    }

    private function dropIdentifierColumns(string $tableName, string $base): void
    {
        $this->dropPhoneColumns($tableName, $base);
    }

    private function dropEmailColumns(string $tableName, string $base): void
    {
        if (! Schema::hasTable($tableName)) {
            return;
        }

        Schema::table($tableName, function (Blueprint $table) use ($tableName, $base) {
            $table->dropIndex("{$tableName}_{$base}_hash_idx");
            $table->dropColumn(["{$base}_encrypted", "{$base}_hash", "{$base}_masked"]);
        });
    }
};
