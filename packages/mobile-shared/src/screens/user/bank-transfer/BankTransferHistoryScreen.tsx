import React from 'react';
import { TransactionHistoryScreen } from '../transactions/TransactionHistoryScreen';

/** Transfers to banks, from the full history. */
export function BankTransferHistoryScreen() {
  return <TransactionHistoryScreen preset={{ type: 'bank_transfer', title: 'Bank transfers' }} />;
}
