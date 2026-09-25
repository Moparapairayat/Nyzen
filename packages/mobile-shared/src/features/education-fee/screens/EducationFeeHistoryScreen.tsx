import React from 'react';
import { TransactionHistoryScreen } from '../../transactions/screens/TransactionHistoryScreen';

/** Education fees paid from the wallet, from the full history. */
export function EducationFeeHistoryScreen() {
  return <TransactionHistoryScreen preset={{ type: 'education_fee', title: 'Education fees' }} />;
}
