import type { Id } from "@admigo/core";
import { useNavigate, useParams, useRouterState } from "@tanstack/react-router";
import { useAdmin } from "@/shared/api";
import { EDIT_OF_PARAM, EDIT_PARAM, PEEK_OF_PARAM, PEEK_PARAM } from "@/shared/config";
import { routeSearch } from "@/shared/lib";
import { idOfSegment, idSegment } from "./record-key";

const PARAMS = {
  peek: { id: PEEK_PARAM, of: PEEK_OF_PARAM, listImplied: true },
  edit: { id: EDIT_PARAM, of: EDIT_OF_PARAM, listImplied: false },
} as const;

export interface RecordParam {
  readonly record: { readonly resource: string; readonly id: string } | undefined;
  readonly open: (resource: string, id: Id) => void;
  readonly close: () => void;
}

export function useRecordParam(name: keyof typeof PARAMS): RecordParam {
  const { id: idParam, of: ofParam, listImplied } = PARAMS[name];
  const admin = useAdmin();
  const navigate = useNavigate();
  const route = useParams({ strict: false });
  const listed = listImplied && route.id === undefined ? route.resource : undefined;
  const params = new URLSearchParams(
    useRouterState({ select: (state) => state.location.searchStr }),
  );
  const segment = params.get(idParam);
  const def = admin.findResource(params.get(ofParam) ?? listed)?.def;
  const write = (replace: boolean) =>
    void navigate({ to: ".", search: routeSearch(params), replace });
  return {
    record:
      def === undefined || segment === null
        ? undefined
        : { resource: def.name, id: idOfSegment(def, segment) },
    open: (resource, id) => {
      const target = admin.findResource(resource)?.def;
      if (target === undefined) return;
      params.set(idParam, idSegment(target, String(id)));
      if (resource === listed) params.delete(ofParam);
      else params.set(ofParam, resource);
      write(segment !== null);
    },
    close: () => {
      params.delete(idParam);
      params.delete(ofParam);
      write(true);
    },
  };
}
