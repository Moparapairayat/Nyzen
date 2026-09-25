import React from 'react';
import { TransactionHistoryScreen } from '../../transactions/screens/TransactionHistoryScreen';

/** Money sent to other people, from the full history. */
export function SendMoneyHistoryScreen() {
  return <TransactionHistoryScreen preset={{ type: 'transfer', title: 'Sent money' }} />;
}
