import type { ResourceDef } from "@admigo/core";
import { useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { useFormat } from "@/shared/i18n";
import { paramFilters } from "./filter-fields";
import type { Filter } from "./filter-fields";

const NONE: readonly Filter[] = [];

export function usePageFilters(def: ResourceDef, enabled: boolean): readonly Filter[] {
  const searchStr = useRouterState({ select: (state) => state.location.searchStr });
  const { phoneCountry } = useFormat();
  const [initial] = useState(() =>
    enabled ? paramFilters(def, new URLSearchParams(searchStr), phoneCountry) : NONE,
  );
  return initial;
}
