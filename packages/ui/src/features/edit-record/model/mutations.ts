import { isRecord } from "@admigo/core/primitives";
import type { AdminResource, Id } from "@admigo/core";
import { hashKey, useMutation, useQueryClient } from "@tanstack/react-query";
import type { QueryKey, UseMutationResult } from "@tanstack/react-query";
import { keys, changedQueries, useAdmin } from "@/shared/api";
import { recordId, updateKey } from "@/entities/resource";
import { useNotify } from "@/shared/lib";
import type { PromiseTexts } from "@/shared/lib";
import { revealSecret } from "./secret";
import type { RevealedSecret } from "./secret";

export type UploadProgress = (loaded: number, total: number) => void;

export interface CreateVariables<T extends object> {
  readonly data: Partial<T>;
  readonly onUploadProgress?: UploadProgress;
}

export interface UpdateVariables<T extends object> extends CreateVariables<T> {
  readonly id: Id;
}

export interface MutationOptions {
  readonly toast?: false;
  readonly done?: string;
}

export interface CreateOptions extends MutationOptions {
  readonly onSecret?: (secret: RevealedSecret) => void;
}

const CREATE: PromiseTexts = {
  loading: ($) => $.notifications.create.pending,
  success: ($) => $.notifications.create.success,
  error: ($) => $.notifications.create.error,
  unconfirmed: ($) => $.notifications.create.unconfirmed,
};
const UPDATE: PromiseTexts = {
  loading: ($) => $.notifications.update.pending,
  success: ($) => $.notifications.update.success,
  error: ($) => $.notifications.update.error,
  unconfirmed: ($) => $.notifications.update.unconfirmed,
};
const DELETE: PromiseTexts = {
  loading: ($) => $.notifications.delete.pending,
  success: ($) => $.notifications.delete.success,
  error: ($) => $.notifications.delete.error,
  unconfirmed: ($) => $.notifications.delete.unconfirmed,
};

function useAnnounce(options: MutationOptions) {
  const notify = useNotify();
  return <T>(run: () => Promise<T>, texts: PromiseTexts): Promise<T> =>
    options.toast === false ? run() : notify.promise(run, texts, options.done);
}

function useInvalidateResource(
  resource: AdminResource<object>,
): (fresh?: QueryKey) => Promise<void> {
  const client = useQueryClient();
  const admin = useAdmin();
  return (fresh) => {
    const affected = changedQueries(admin, resource.def.name);
    const kept = fresh === undefined ? undefined : hashKey(fresh);
    return client.invalidateQueries({
      predicate: (query) => affected(query) && query.queryHash !== kept,
    });
  };
}

export function useCreateRecord<T extends object>(
  resource: AdminResource<T>,
  options: CreateOptions = {},
): UseMutationResult<unknown, Error, CreateVariables<T>> {
  const client = useQueryClient();
  const invalidate = useInvalidateResource(resource);
  const announce = useAnnounce(options);
  return useMutation({
    mutationFn: async ({ data, onUploadProgress }: CreateVariables<T>) => {
      const created: unknown = await announce(
        () => resource.create(data, onUploadProgress === undefined ? {} : { onUploadProgress }),
        CREATE,
      );
      const { record, secret } = revealSecret(resource.def, created);
      if (secret !== undefined) options.onSecret?.(secret);
      return record;
    },
    onSuccess: (record) => {
      const id = isRecord(record) ? recordId(resource.def, record) : undefined;
      if (id !== undefined) client.setQueryData(keys.record(resource.def.name, id), record);
    },
    onSettled: () => invalidate(),
  });
}

export function useUpdateRecord<T extends object>(
  resource: AdminResource<T>,
  options: MutationOptions = {},
): UseMutationResult<T, Error, UpdateVariables<T>> {
  const client = useQueryClient();
  const invalidate = useInvalidateResource(resource);
  const announce = useAnnounce(options);
  return useMutation({
    mutationKey: updateKey(resource.def.name),
    mutationFn: ({ id, data, onUploadProgress }: UpdateVariables<T>) =>
      announce(
        () => resource.update(id, data, onUploadProgress === undefined ? {} : { onUploadProgress }),
        UPDATE,
      ),
    onSuccess: (saved, { id }) => {
      client.setQueryData(keys.record(resource.def.name, id), saved);
    },
    onSettled: (_saved, _error, { id }) => invalidate(keys.record(resource.def.name, id)),
  });
}

export function useDeleteRecord<T extends object>(
  resource: AdminResource<T>,
  options: MutationOptions = {},
): UseMutationResult<void, Error, Id> {
  const client = useQueryClient();
  const invalidate = useInvalidateResource(resource);
  const announce = useAnnounce(options);
  return useMutation({
    mutationFn: (id: Id) => announce(() => resource.delete(id), DELETE),
    onSuccess: (_result, id) => {
      client.removeQueries({ queryKey: keys.record(resource.def.name, id) });
    },
    onSettled: () => invalidate(),
  });
}

export interface InvokeVariables {
  readonly operation: string;
  readonly id: Id;
  readonly param: string;
  readonly value: unknown;
}

export function useInvokeOnRecord(
  resource: AdminResource<object>,
): UseMutationResult<unknown, Error, InvokeVariables> {
  const admin = useAdmin();
  const invalidate = useInvalidateResource(resource);
  return useMutation({
    mutationFn: ({ operation, id, param, value }: InvokeVariables) => {
      const found = admin.config.operations.find((candidate) => candidate.id === operation);
      const key = found?.params.find((entry) => entry.in === "path")?.name;
      return admin.invoke(operation, {
        ...(key === undefined ? {} : { path: { [key]: id } }),
        body: { [param]: value },
      });
    },
    onSettled: () => invalidate(),
  });
}
