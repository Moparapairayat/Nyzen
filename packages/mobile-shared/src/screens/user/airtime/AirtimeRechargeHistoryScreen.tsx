import React from 'react';
import { TransactionHistoryScreen } from '../transactions/TransactionHistoryScreen';

/** Mobile top-ups paid from the wallet, from the full history. */
export function AirtimeRechargeHistoryScreen() {
  return <TransactionHistoryScreen preset={{ type: 'airtime', title: 'Recharges' }} />;
}
