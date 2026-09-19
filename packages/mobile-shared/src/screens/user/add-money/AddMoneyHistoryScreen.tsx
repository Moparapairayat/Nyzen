import React from 'react';
import { TransactionHistoryScreen } from '../transactions/TransactionHistoryScreen';

/** Top-ups into any balance, from the full history. */
export function AddMoneyHistoryScreen() {
  return <TransactionHistoryScreen preset={{ type: 'add_money', title: 'Top-ups' }} />;
}
