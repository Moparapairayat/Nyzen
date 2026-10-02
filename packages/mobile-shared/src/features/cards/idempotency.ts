import { useCallback, useRef } from 'react';

const freshKey = (prefix: string) =>
  `${prefix}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 10)}`;

/**
 * One key for one thing the customer means to do (an order, a top-up, a withdrawal, a close).
 * It's kept while the network drops, so trying again can't do it twice; once the server has
 * answered (done or refused), the next attempt is a new request with a new key.
 */
export function useIdempotencyKey(prefix: string) {
  const ref = useRef(freshKey(prefix));
  const key = useCallback(() => ref.current, []);
  const renew = useCallback(() => {
    ref.current = freshKey(prefix);
  }, [prefix]);
  return { key, renew };
}

/** Whether the server answered at all, as opposed to the request never arriving or timing out. */
export const serverAnswered = (error: unknown) => Boolean((error as any)?.response || (error as any)?.status);
