import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Keep recent data warm so screens feel instant when revisited.
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      // Cached data still shows at once; it is only fetched again when older than
      // staleTime or invalidated, so a revisited screen never keeps a stale balance.
      refetchOnMount: true,
      retry: 1,
      // Prevent loading flicker during refetch by reusing previous data.
      placeholderData: (previousData) => previousData,
    },
    mutations: {
      // Avoid slow duplicate retries for write actions (send money, add money, etc.).
      retry: 0,
    },
  },
});

/**
 * Call after any request that moves money. A transfer changes balances,
 * histories, limits, statements and rewards under many different query keys,
 * so everything is marked stale: what is on screen (Home included, which stays
 * mounted under the flow) reloads now, and the rest reloads when next opened.
 */
export function refreshMoneyData(client: QueryClient = queryClient): void {
  void client.invalidateQueries();
}
