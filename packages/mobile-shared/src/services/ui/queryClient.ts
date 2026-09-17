import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Keep recent data warm so screens feel instant when revisited.
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      refetchOnMount: false,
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
