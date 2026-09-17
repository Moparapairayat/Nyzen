<?php

namespace App\Services;

class TransactionTaxonomyService
{
    /**
     * @return list<string>
     */
    public function typesForCategory(string $category): array
    {
        return match (strtolower(trim($category))) {
            'wallet' => [
                'add_money',
                'transfer',
                'transfer_receive',
                'request_money',
                'bank_account_setup_fee',
                'bank_account_monthly_fee',
                'crypto_buy_funding',
                'virtual_card_fund',
                'virtual_card_issue',
            ],
            'payments' => [
                'make_payment',
                'bill_pay',
                'airtime',
                'education_fee',
                'donation',
                'gift_card',
            ],
            'banking' => [
                'bank_transfer',
                'remittance',
                'mfs',
                'microfinance',
            ],
            'growth' => [
                'loan',
                'loan_repayment',
                'savings',
                'savings_due_payment',
                'savings_maturity',
                'investment',
                'investment_return',
                'investment_exit',
                'investment_cancel',
                'investment_maturity',
            ],
            'crypto' => [
                'crypto_buy',
                'crypto_sell',
                'crypto_send',
                'crypto_deposit',
            ],
            default => [],
        };
    }

    public function categoryForType(string $type): string
    {
        $normalized = strtolower(trim($type));

        if (str_starts_with($normalized, 'crypto_')) {
            return 'crypto';
        }

        if (str_starts_with($normalized, 'loan')
            || str_starts_with($normalized, 'savings')
            || str_starts_with($normalized, 'investment')) {
            return 'growth';
        }

        if (in_array($normalized, $this->typesForCategory('banking'), true)) {
            return 'banking';
        }

        if (in_array($normalized, $this->typesForCategory('payments'), true)) {
            return 'payments';
        }

        return 'wallet';
    }

    public function titleForType(string $type, ?string $direction = null): string
    {
        $normalized = strtolower(trim($type));
        $normalizedDirection = strtolower(trim((string) $direction));

        if ($normalized === 'transfer') {
            return $normalizedDirection === 'credit' ? 'Received Money' : 'Send Money';
        }

        return match ($normalized) {
            'add_money' => 'Add Money',
            'transfer_receive' => 'Money Received',
            'make_payment' => 'Payment',
            'bill_pay' => 'Bill Pay',
            'bank_transfer' => 'Bank Transfer',
            'request_money' => 'Request Money',
            'remittance' => 'Remittance',
            'airtime' => 'Airtime',
            'mfs' => 'MFS Transfer',
            'microfinance' => 'Microfinance',
            'education_fee' => 'Education Fee',
            'donation' => 'Donation',
            'gift_card' => 'Gift Card',
            'loan' => 'Loan Credit',
            'loan_repayment' => 'Loan Repayment',
            'savings' => 'Savings Plan',
            'savings_due_payment' => 'Savings Contribution',
            'savings_maturity' => 'Savings Maturity',
            'investment' => 'Investment',
            'investment_return' => 'Investment Return',
            'investment_exit' => 'Investment Exit',
            'investment_cancel' => 'Investment Refund',
            'investment_maturity' => 'Investment Maturity',
            'crypto_buy' => 'Crypto Buy',
            'crypto_buy_funding' => 'Crypto Wallet Funding',
            'crypto_sell' => 'Crypto Sell',
            'crypto_send' => 'Crypto Send',
            'crypto_deposit' => 'Crypto Deposit',
            'bank_account_setup_fee' => 'Bank Account Setup Fee',
            'bank_account_monthly_fee' => 'Bank Account Monthly Fee',
            'virtual_card_fund' => 'Virtual Card Funding',
            'virtual_card_issue' => 'Virtual Card Issue Fee',
            default => ucwords(str_replace(['_', '-'], ' ', $normalized !== '' ? $normalized : 'transaction')),
        };
    }

    public function iconForType(string $type, ?string $direction = null): string
    {
        $normalized = strtolower(trim($type));
        $normalizedDirection = strtolower(trim((string) $direction));

        return match ($normalized) {
            'add_money' => 'add-circle-outline',
            'transfer' => $normalizedDirection === 'credit' ? 'download-outline' : 'send-outline',
            'transfer_receive' => 'download-outline',
            'cash_out' => 'cash-outline',
            'make_payment' => 'card-outline',
            'bill_pay' => 'receipt-outline',
            'bank_transfer' => 'swap-horizontal-outline',
            'request_money' => 'hand-right-outline',
            'remittance' => 'globe-outline',
            'airtime' => 'phone-portrait-outline',
            'mfs' => 'wallet-outline',
            'microfinance' => 'business-outline',
            'education_fee' => 'school-outline',
            'donation' => 'heart-outline',
            'gift_card' => 'gift-outline',
            'loan', 'loan_repayment' => 'cash-outline',
            'savings', 'savings_due_payment', 'savings_maturity' => 'shield-checkmark-outline',
            'investment', 'investment_return', 'investment_exit', 'investment_cancel', 'investment_maturity' => 'trending-up-outline',
            'crypto_buy', 'crypto_sell', 'crypto_send', 'crypto_deposit', 'crypto_buy_funding' => 'logo-bitcoin',
            'bank_account_setup_fee', 'bank_account_monthly_fee' => 'business-outline',
            'virtual_card_fund', 'virtual_card_issue' => 'card-outline',
            default => 'wallet-outline',
        };
    }
}
