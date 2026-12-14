import { useParams, useRouterState } from "@tanstack/react-router";
import { useMemo } from "react";
import { activeView, defaultQuery } from "@/entities/resource";
import { useAdmin } from "@/shared/api";

export interface CurrentPlace {
  readonly resource: string | undefined;
  readonly view: string | undefined;
}

export function useCurrentPlace(): CurrentPlace {
  const admin = useAdmin();
  const { resource: name, id } = useParams({ strict: false });
  const searchStr = useRouterState({ select: (state) => state.location.searchStr });
  return useMemo(() => {
    const resource = admin.findResource(name);
    if (resource === undefined || id !== undefined) return { resource: name, view: undefined };
    const { query } = resource.parseQuery(new URLSearchParams(searchStr), {
      defaults: defaultQuery(resource.def),
    });
    const view = activeView(resource.def, query);
    return { resource: name, view: view?.isDefault === true ? undefined : view?.id };
  }, [admin, id, name, searchStr]);
}
