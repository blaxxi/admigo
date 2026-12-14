import { notifyManager, useQueryClient } from "@tanstack/react-query";
import type { QueryCacheNotifyEvent, QueryClient } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";

export type CacheEventFilter = (event: QueryCacheNotifyEvent) => boolean;

export function useCacheValue<T>(read: (client: QueryClient) => T, touches: CacheEventFilter): T {
  const client = useQueryClient();
  const subscribe = useCallback(
    (notify: () => void) =>
      client.getQueryCache().subscribe(
        notifyManager.batchCalls((event: QueryCacheNotifyEvent) => {
          if (touches(event)) notify();
        }),
      ),
    [client, touches],
  );
  return useSyncExternalStore(subscribe, () => read(client));
}
