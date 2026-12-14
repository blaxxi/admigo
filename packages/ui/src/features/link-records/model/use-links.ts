import type { AdminResource, Id, OperationDef } from "@admigo/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { bodyName, pathInput } from "@/entities/resource";
import type { LinkedRef, LinkOperations } from "@/entities/resource";
import { changedQueries, useAdmin } from "@/shared/api";
import { useNotify } from "@/shared/lib";

interface Change {
  readonly ref: LinkedRef;
  readonly linked: boolean;
}

export interface Links {
  readonly toggle: (ref: LinkedRef, linked: boolean) => void;
  readonly editable: boolean;
  readonly busy: ReadonlySet<string>;
}

function idsBody(operation: OperationDef, ids: readonly Id[]) {
  const name = bodyName(operation, "list");
  return name === undefined ? {} : { body: { [name]: ids } };
}

export function useLinks(
  resource: AdminResource,
  recordId: Id,
  current: readonly LinkedRef[],
  operations: LinkOperations,
  field: string,
): Links {
  const admin = useAdmin();
  const client = useQueryClient();
  const notify = useNotify();
  const { attach, detach, sync } = operations;
  const change = useMutation({
    mutationFn: async ({ ref, linked }: Change) => {
      if (linked && detach !== undefined) {
        return admin.invoke(detach.id, { path: pathInput(detach, [recordId, ref.id]) });
      }
      if (!linked && attach !== undefined) {
        return admin.invoke(attach.id, {
          path: pathInput(attach, [recordId]),
          ...idsBody(attach, [ref.id]),
        });
      }
      if (sync === undefined) return undefined;
      const ids = current.map((item) => item.id).filter((id) => id !== ref.id);
      return admin.invoke(sync.id, {
        path: pathInput(sync, [recordId]),
        ...idsBody(sync, linked ? ids : [...ids, ref.id]),
      });
    },
    onSuccess: (_result, { ref, linked }) =>
      notify.success(($) => (linked ? $.links.detached : $.links.attached), { title: ref.title }),
    onError: () => notify.error(($) => $.links.failed, { field }),
    onSettled: () =>
      client.invalidateQueries({ predicate: changedQueries(admin, resource.def.name) }),
  });
  const busy = new Set(
    change.isPending && change.variables !== undefined ? [String(change.variables.ref.id)] : [],
  );
  return {
    toggle: (ref, linked) => change.mutate({ ref, linked }),
    editable: sync !== undefined || (attach !== undefined && detach !== undefined),
    busy,
  };
}
