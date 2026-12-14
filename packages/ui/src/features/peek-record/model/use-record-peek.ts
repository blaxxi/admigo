import type { Id } from "@admigo/core";
import { useNavigate } from "@tanstack/react-router";
import { useRecordParam } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { ROUTE_PATHS } from "@/shared/config";
import { useMediaQuery } from "@/shared/lib";

const WIDE = "(min-width: 1024px)";

export interface RecordPeekControls {
  readonly open: (resource: string, id: Id) => void;
  readonly close: () => void;
}

export function useRecordPeek(): RecordPeekControls {
  const admin = useAdmin();
  const navigate = useNavigate();
  const wide = useMediaQuery(WIDE);
  const { open, close } = useRecordParam("peek");
  return {
    open: (resource, id) => {
      if (wide || admin.findResource(resource)?.def.operations.get !== true) open(resource, id);
      else void navigate({ to: ROUTE_PATHS.record, params: { resource, id: String(id) } });
    },
    close,
  };
}
