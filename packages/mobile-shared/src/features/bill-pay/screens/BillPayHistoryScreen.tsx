import React from 'react';
import { TransactionHistoryScreen } from '../../transactions/screens/TransactionHistoryScreen';

/** Bills paid from the wallet, from the full history. */
export function BillPayHistoryScreen() {
  return <TransactionHistoryScreen preset={{ type: 'bill_pay', title: 'Bills' }} />;
}
