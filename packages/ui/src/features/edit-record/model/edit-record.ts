import type { Id } from "@admigo/core";
import { useNavigate } from "@tanstack/react-router";
import { useRecordParam } from "@/entities/resource";
import { ROUTE_PATHS, useSettings } from "@/shared/config";

export function useEditInDialog(resource: string): boolean {
  return useSettings().forms?.[resource]?.edit === "dialog";
}

export function useEditRecord(): (resource: string, id: Id) => void {
  const navigate = useNavigate();
  const { forms } = useSettings();
  const { open } = useRecordParam("edit");
  return (resource, id) => {
    if (forms?.[resource]?.edit === "dialog") open(resource, id);
    else void navigate({ to: ROUTE_PATHS.edit, params: { resource, id: String(id) } });
  };
}
