import type { AdminResource, Id } from "@admigo/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { GalleryOperations } from "@/entities/resource";
import { changedQueries, useAdmin } from "@/shared/api";
import { useNotify } from "@/shared/lib";
import { bodyName, pathInput } from "@/entities/resource";

export interface GalleryEdits {
  readonly refresh: () => Promise<void>;
  readonly reorder: ((ids: readonly Id[]) => Promise<unknown>) | undefined;
  readonly remove: ((imageId: Id) => Promise<unknown>) | undefined;
  readonly reordering: boolean;
}

export function useGalleryEdits(
  resource: AdminResource,
  recordId: Id,
  operations: GalleryOperations,
): GalleryEdits {
  const admin = useAdmin();
  const client = useQueryClient();
  const notify = useNotify();
  const refresh = useCallback(
    () => client.invalidateQueries({ predicate: changedQueries(admin, resource.def.name) }),
    [admin, client, resource.def.name],
  );
  const { order, remove } = operations;
  const reorder = useMutation({
    mutationFn: async (ids: readonly Id[]) => {
      if (order === undefined) return undefined;
      const field = bodyName(order, "list");
      return admin.invoke(order.id, {
        path: pathInput(order, [recordId]),
        ...(field === undefined ? {} : { body: { [field]: ids } }),
      });
    },
    onSuccess: () => notify.success(($) => $.gallery.reordered),
    onError: () => notify.error(($) => $.gallery.reorderFailed),
    onSettled: refresh,
  });
  const removal = useMutation({
    mutationFn: async (imageId: Id) =>
      remove === undefined
        ? undefined
        : admin.invoke(remove.id, { path: pathInput(remove, [recordId, imageId]) }),
    onSuccess: () => notify.success(($) => $.gallery.removed),
    onError: () => notify.error(($) => $.gallery.removeFailed),
    onSettled: refresh,
  });
  return {
    refresh,
    reorder: order === undefined ? undefined : (ids) => reorder.mutateAsync(ids),
    remove: remove === undefined ? undefined : (imageId) => removal.mutateAsync(imageId),
    reordering: reorder.isPending,
  };
}
