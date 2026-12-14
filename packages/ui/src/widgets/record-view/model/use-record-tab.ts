import { useNavigate, useRouterState } from "@tanstack/react-router";
import { routeSearch } from "@/entities/resource";
import { TAB_PARAM } from "@/shared/config";

export interface RecordTab {
  readonly tab: string | undefined;
  readonly setTab: (tab: string | undefined) => void;
}

export function useRecordTab(): RecordTab {
  const navigate = useNavigate();
  const searchStr = useRouterState({ select: (state) => state.location.searchStr });
  const tab = new URLSearchParams(searchStr).get(TAB_PARAM) ?? undefined;
  return {
    tab,
    setTab: (next) => {
      const params = new URLSearchParams(searchStr);
      if (next === undefined) params.delete(TAB_PARAM);
      else params.set(TAB_PARAM, next);
      void navigate({ to: ".", search: routeSearch(params), replace: true });
    },
  };
}
