import { evaluateRule } from "@admigo/core";
import type { AdminResource } from "@admigo/core";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useState } from "react";
import { resourceQueries, useAdmin } from "@/shared/api";

type Row = Readonly<Record<string, unknown>>;

const SECOND_MS = 1000;

export interface AutoRefresh {
  readonly refresh: () => Promise<void>;
  readonly updatedAt: Date;
  readonly every: number | undefined;
  readonly refreshing: boolean;
}

export function refreshWanted(resource: AdminResource, rows: readonly Row[]): boolean {
  const settings = resource.def.refresh;
  if (settings === undefined) return false;
  const rule = settings.while;
  return rule === undefined || rows.some((row) => evaluateRule(rule, { ...row }));
}

export function useAutoRefresh(name: string, rows: readonly Row[] = []): AutoRefresh {
  const admin = useAdmin();
  const resource = admin.resource(name);
  const client = useQueryClient();
  const [updatedAt, setUpdatedAt] = useState(() => new Date());
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    try {
      await client.invalidateQueries({ predicate: resourceQueries(admin, resource.def.name) });
    } finally {
      setRefreshing(false);
      setUpdatedAt(new Date());
    }
  };
  const tick = useEffectEvent(() => {
    if (document.visibilityState === "visible") void refresh();
  });
  const settings = resource.def.refresh;
  const every = refreshWanted(resource, rows) ? settings?.every : settings?.otherwise;
  useEffect(() => {
    if (every === undefined) return undefined;
    const timer = window.setInterval(tick, every * SECOND_MS);
    return () => window.clearInterval(timer);
  }, [every]);
  return { refresh, updatedAt, every, refreshing };
}
