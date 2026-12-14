import type { AdminResource } from "@admigo/core";
import { useMutation } from "@tanstack/react-query";
import { useAdmin } from "@/shared/api";
import { useNotify } from "@/shared/lib";
import { invokeInput } from "./invoke-input";
import { canReorder, dropRequests, reorderRequest } from "./reorder";
import type { ReorderRequest } from "./reorder";
import { useInvalidate } from "./use-run-action";

type Row = Readonly<Record<string, unknown>>;

export interface RowOrder {
  readonly up?: () => void;
  readonly down?: () => void;
  readonly drop?: (over: Row) => boolean;
}

export function useReorder(resource: AdminResource, rows: readonly Row[]): (row: Row) => RowOrder {
  const admin = useAdmin();
  const invalidate = useInvalidate(resource);
  const notify = useNotify();
  const { def } = resource;
  const send = async (row: Row, request: ReorderRequest) => {
    const operation = admin.config.operations.find((own) => own.id === request.operationId);
    if (operation === undefined) return;
    const id = row[def.idField];
    const target =
      typeof id === "string" || typeof id === "number"
        ? ({ kind: "record", id, record: row } as const)
        : ({ kind: "none" } as const);
    const input = invokeInput(
      operation,
      operation.scope === "member" ? target : { kind: "none" },
      request.body,
    );
    await admin.invoke(operation.id, { ...input, body: request.body });
  };
  const move = useMutation({
    mutationFn: async ({
      row,
      direction,
    }: {
      readonly row: Row;
      readonly direction: "up" | "down";
    }) => {
      const request = reorderRequest(def, rows, row, direction);
      if (request !== undefined) await send(row, request);
    },
    onError: () => notify.error(($) => $.actions.reorderFailed),
    onSettled: () => invalidate(),
  });
  const drop = useMutation({
    mutationFn: async ({
      row,
      requests,
    }: {
      readonly row: Row;
      readonly requests: readonly ReorderRequest[];
    }) => {
      for (const request of requests) await send(row, request);
    },
    onError: () => notify.error(($) => $.actions.reorderFailed),
    onSettled: () => invalidate(),
  });
  return (row) => {
    if (def.reorder === undefined) return {};
    return {
      ...(canReorder(def, rows, row, "up") && { up: () => move.mutate({ row, direction: "up" }) }),
      ...(canReorder(def, rows, row, "down") && {
        down: () => move.mutate({ row, direction: "down" }),
      }),
      drop: (over: Row) => {
        const requests = dropRequests(def, rows, row, over);
        if (requests.length === 0) return false;
        drop.mutate({ row, requests });
        return true;
      },
    };
  };
}
