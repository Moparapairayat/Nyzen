import React from 'react';
import { useRoute } from '@react-navigation/native';
import { SendMoneyScreen } from '../../send-money/screens/SendMoneyScreen';

/** Asking someone to pay starts the way paying them does: pick the person. */
export function RequestMoneyScreen() {
  const route = useRoute<any>();
  const amount = String(route.params?.amount ?? '').trim();
  const note = String(route.params?.note ?? '').trim();
  return (
    <SendMoneyScreen
      purpose="request"
      prefill={amount || note ? { amount: amount || undefined, note: note || undefined } : undefined}
    />
  );
}
