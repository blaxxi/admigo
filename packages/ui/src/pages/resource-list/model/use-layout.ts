import type { AdminResource, FieldDef } from "@admigo/core";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { boardFields, listArchetypes, pickArchetype, routeSearch } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { BOARD_PARAM, useSettings, VIEW_PARAM } from "@/shared/config";
import type { ListArchetype } from "@/shared/config";
import { boardField } from "./board";

const TABLE = "";

export interface ListLayout {
  readonly archetypes: readonly ListArchetype[];
  readonly archetype: ListArchetype;
  readonly fields: readonly FieldDef[];
  readonly board: FieldDef | undefined;
  readonly choose: (archetype: ListArchetype, field?: string) => void;
}

function wantedFrom(params: URLSearchParams): string | undefined {
  const view = params.get(VIEW_PARAM);
  if (view !== null) return view;
  const board = params.get(BOARD_PARAM);
  if (board === null) return undefined;
  return board === TABLE ? "table" : "board";
}

export function useListLayout(resource: AdminResource): ListLayout {
  const admin = useAdmin();
  const searchStr = useRouterState({ select: (state) => state.location.searchStr });
  const navigate = useNavigate();
  const settings = useSettings();
  const { def } = resource;
  const preset = settings.boards[def.name];
  const configured = settings.views?.[def.name];
  const find = useCallback((name: string) => admin.findResource(name)?.def, [admin]);
  const archetypes = useMemo(() => listArchetypes(def, find, configured), [def, find, configured]);
  const params = new URLSearchParams(searchStr);
  const fallback = pickArchetype(def, find, { configured });
  const archetype = pickArchetype(def, find, { configured, wanted: wantedFrom(params) });
  const fields = boardFields(def);
  const board =
    archetype === "board" ? boardField(def, params.get(BOARD_PARAM) || preset) : undefined;
  const choose = useCallback(
    (next: ListArchetype, field?: string) => {
      const kept = new URLSearchParams(searchStr);
      kept.delete(BOARD_PARAM);
      kept.delete(VIEW_PARAM);
      if (next === "board") {
        const grouped = field ?? board?.name ?? boardField(def, preset)?.name;
        if (grouped !== undefined) kept.set(BOARD_PARAM, grouped);
      } else if (next !== fallback) {
        kept.set(VIEW_PARAM, next);
      }
      void navigate({ to: ".", search: routeSearch(kept), replace: true });
    },
    [board?.name, def, fallback, navigate, preset, searchStr],
  );
  return { archetypes, archetype, fields, board, choose };
}
