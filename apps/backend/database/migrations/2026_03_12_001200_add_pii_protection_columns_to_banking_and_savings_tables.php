<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $this->addBankBeneficiaryColumns();
        $this->addIdentifierColumns('user_bank_accounts', 'account_number');
        $this->addIdentifierColumns('savings_plans', 'account_number');
    }

    public function down(): void
    {
        $this->dropBankBeneficiaryColumns();
        $this->dropIdentifierColumns('user_bank_accounts', 'account_number');
        $this->dropIdentifierColumns('savings_plans', 'account_number');
    }

    private function addBankBeneficiaryColumns(): void
    {
        if (! Schema::hasTable('bank_beneficiaries')) {
            return;
        }

        Schema::table('bank_beneficiaries', function (Blueprint $table) {
            if (! Schema::hasColumn('bank_beneficiaries', 'account_number_encrypted')) {
                $table->text('account_number_encrypted')->nullable()->after('account_number');
            }
            if (! Schema::hasColumn('bank_beneficiaries', 'account_number_hash')) {
                $table->string('account_number_hash', 64)->nullable()->after('account_number_encrypted');
                $table->index('account_number_hash', 'bank_beneficiaries_account_number_hash_idx');
                $table->index(['user_id', 'bank_name', 'account_number_hash'], 'bank_beneficiaries_user_bank_account_hash_idx');
            }
            if (! Schema::hasColumn('bank_beneficiaries', 'account_number_last4')) {
                $table->string('account_number_last4', 4)->nullable()->after('account_number_hash');
                $table->index('account_number_last4', 'bank_beneficiaries_account_number_last4_idx');
            }
        });
    }

    private function dropBankBeneficiaryColumns(): void
    {
        if (! Schema::hasTable('bank_beneficiaries')) {
            return;
        }

        Schema::table('bank_beneficiaries', function (Blueprint $table) {
            $table->dropIndex('bank_beneficiaries_account_number_hash_idx');
            $table->dropIndex('bank_beneficiaries_user_bank_account_hash_idx');
            $table->dropIndex('bank_beneficiaries_account_number_last4_idx');
            $table->dropColumn(['account_number_encrypted', 'account_number_hash', 'account_number_last4']);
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

    private function dropIdentifierColumns(string $tableName, string $base): void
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
};
