import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { routeSearch } from "@/shared/lib";

const FIRST_PAGE = 1;

function pageIn(searchStr: string, param: string): number {
  const page = Number(new URLSearchParams(searchStr).get(param));
  return Number.isInteger(page) && page > FIRST_PAGE ? page : FIRST_PAGE;
}

export function usePageAt(param: string | undefined): readonly [number, (page: number) => void] {
  const [own, setOwn] = useState(FIRST_PAGE);
  const navigate = useNavigate();
  const searchStr = useRouterState({ select: (state) => state.location.searchStr });
  if (param === undefined) return [own, setOwn];
  const at = pageIn(searchStr, param);
  return [
    at,
    (page) => {
      if (page === at) return;
      const params = new URLSearchParams(searchStr);
      if (page > FIRST_PAGE) params.set(param, String(page));
      else params.delete(param);
      void navigate({ to: ".", search: routeSearch(params) });
    },
  ];
}
