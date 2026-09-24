import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';

// Whether balances are hidden, shared by every screen and remembered between launches.
const KEY = 'balances_hidden';
let hidden = false;
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((listener) => listener());

SecureStore.getItemAsync(KEY)
  .then((value) => {
    hidden = value === '1';
    notify();
  })
  .catch(() => undefined);

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function setBalancesHidden(next: boolean) {
  hidden = next;
  notify();
  SecureStore.setItemAsync(KEY, next ? '1' : '0').catch(() => undefined);
}

/** [hidden, setHidden]: the same value on every screen that shows a balance. */
export function useBalancesHidden(): [boolean, (next: boolean) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => hidden,
    () => hidden,
  );
  return [value, setBalancesHidden];
}
