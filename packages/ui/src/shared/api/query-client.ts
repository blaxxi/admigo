import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { retryDelay, shouldRetry, unauthorizedLatch } from "./errors";
import { keys } from "./keys";

const FRESH_FOR_MS = 30_000;

export interface QueryClientOptions {
  readonly onUnauthorized: () => void;
}

export function createQueryClient({ onUnauthorized }: QueryClientOptions): QueryClient {
  const { onError, onSuccess } = unauthorizedLatch(onUnauthorized);
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError, onSuccess }),
    mutationCache: new MutationCache({
      onError,
      onSuccess: () => {
        onSuccess();
        void client.invalidateQueries({ queryKey: keys.endpoints() });
      },
    }),
    defaultOptions: { queries: { retry: shouldRetry, retryDelay, staleTime: FRESH_FOR_MS } },
  });
  return client;
}
