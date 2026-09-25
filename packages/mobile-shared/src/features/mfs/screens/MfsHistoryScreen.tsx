import React from 'react';
import { TransactionHistoryScreen } from '../../transactions/screens/TransactionHistoryScreen';

/** Transfers to mobile wallets, from the full history. */
export function MfsHistoryScreen() {
  return <TransactionHistoryScreen preset={{ type: 'mfs', title: 'Mobile wallet transfers' }} />;
}
