import { useNavigate } from "@tanstack/react-router";
import { useEditRecord } from "@/features/edit-record";
import { useRecordParam } from "@/entities/resource";
import { useRecordPeek } from "@/features/peek-record";
import { useAdmin } from "@/shared/api";
import { ROUTE_PATHS, useSettings } from "@/shared/config";
import { useMediaQuery } from "@/shared/lib";

const WIDE = "(min-width: 1024px)";

export interface PeekState {
  readonly id: string | undefined;
  readonly open: (id: string) => void;
  readonly close: () => void;
  readonly openPage: (id: string) => void;
}

function restoreFocus(id: string): void {
  requestAnimationFrame(() => {
    const row = document.querySelector<HTMLElement>(`tr[data-row-id="${CSS.escape(id)}"]`);
    row?.focus();
  });
}

export function usePeek(resource: string): PeekState {
  const navigate = useNavigate();
  const wide = useMediaQuery(WIDE);
  const def = useAdmin().findResource(resource)?.def;
  const { record } = useRecordParam("peek");
  const peek = useRecordPeek();
  const edit = useEditRecord();
  const edits = useSettings().forms?.[resource]?.open === "edit" && def?.operations.update === true;
  const id = record?.resource === resource ? record.id : undefined;
  return {
    id: wide || def?.operations.get === false ? id : undefined,
    open: (target) => (edits ? edit : peek.open)(resource, target),
    close: () => {
      if (id === undefined) return;
      peek.close();
      restoreFocus(id);
    },
    openPage: (target) =>
      void navigate({ to: ROUTE_PATHS.record, params: { resource, id: target } }),
  };
}
