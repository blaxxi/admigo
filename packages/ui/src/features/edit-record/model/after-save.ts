import type { ResourceDef } from "@admigo/core";
import { useNavigate } from "@tanstack/react-router";
import { fillTemplate } from "@admigo/core";
import { defaultQuery, recordId, searchFor } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { ROUTE_PATHS, useSettings } from "@/shared/config";
import { createdState } from "./created-answer";

type Row = Readonly<Record<string, unknown>>;

export function useAfterSave(def: ResourceDef): (saved: Row, fallback: () => void) => void {
  const admin = useAdmin();
  const navigate = useNavigate();
  const plan = useSettings().forms?.[def.name]?.afterSave;
  return (saved, fallback) => {
    const path =
      typeof plan?.path === "function"
        ? plan.path(saved)
        : plan?.path === undefined
          ? undefined
          : fillTemplate(plan.path, saved, {
              format: ({ value }) => encodeURIComponent(String(value)),
            });
    if (path !== undefined) {
      void navigate({ to: path });
      return;
    }
    const to = plan?.to;
    const name = to === "record" || to === "list" ? def.name : to;
    const target = admin.findResource(name);
    if (plan === undefined || to === undefined || target === undefined) {
      fallback();
      return;
    }
    const id = plan.id?.(saved) ?? (to === "record" ? recordId(def, saved) : undefined);
    if (id !== undefined && id !== null && to !== "list" && target.def.operations.get) {
      void navigate({
        to: ROUTE_PATHS.record,
        params: { resource: target.def.name, id: String(id) },
        ...(target.def.name === def.name ? { state: createdState(saved) } : {}),
      });
      return;
    }
    const query = { ...defaultQuery(target.def), filters: plan.filters?.(saved) ?? [] };
    void navigate({
      to: ROUTE_PATHS.list,
      params: { resource: target.def.name },
      search: searchFor(target, query),
    });
  };
}
