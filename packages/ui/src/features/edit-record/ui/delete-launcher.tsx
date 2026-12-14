import type { AdminResource, BulkResult, BulkSelection } from "@admigo/core";
import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useDeleteRecord } from "../model/mutations";
import { useNotify } from "@/shared/lib";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Input,
} from "@/shared/ui/shadcn";
import { fillAction } from "@/shared/api";
import { useScopeLabel } from "../model/scope-label";
import type { ActionScope } from "@/shared/api";
import { useInvalidate } from "../model/use-run-action";

const TYPED_CONFIRM_ABOVE = 100;

type Request =
  | {
      readonly kind: "record";
      readonly id: string;
      readonly title: string;
      readonly onDone: () => void;
      readonly record?: Readonly<Record<string, unknown>>;
    }
  | {
      readonly kind: "selection";
      readonly selection: BulkSelection;
      readonly count: number;
      readonly onDone: (result: BulkResult) => void;
    };

export interface DeleteLauncher {
  readonly askRecord: (
    id: string,
    title: string,
    onDone: () => void,
    record?: Readonly<Record<string, unknown>>,
  ) => void;
  readonly askSelection: (
    selection: BulkSelection,
    count: number,
    onDone: (result: BulkResult) => void,
  ) => void;
  readonly dialog: ReactElement | null;
  readonly label: string;
}

function needsTyping(request: Request): boolean {
  return (
    request.kind === "selection" &&
    (request.selection.kind === "query" || request.count > TYPED_CONFIRM_ABOVE)
  );
}

function recordScope(request: Extract<Request, { kind: "record" }>): ActionScope {
  return { record: { ...request.record, title: request.title } };
}

export function useDeleteLauncher(resource: AdminResource): DeleteLauncher {
  const labelOf = useScopeLabel(resource.def);
  const { t } = useTranslation();
  const copy = resource.def.confirmDelete;
  const label = copy?.label ?? t(($) => $.record.delete);
  const inputId = useId();
  const [request, setRequest] = useState<Request | undefined>(undefined);
  const [typed, setTyped] = useState("");
  const remove = useDeleteRecord(resource);
  const notify = useNotify();
  const invalidate = useInvalidate(resource);
  const removeMany = useMutation({
    mutationFn: (selection: BulkSelection) => resource.deleteMany(selection),
    onSettled: () => invalidate(),
  });
  const close = () => {
    setRequest(undefined);
    setTyped("");
  };
  const confirm = () => {
    if (request === undefined) return;
    if (request.kind === "record") {
      void remove.mutateAsync(request.id).then(
        () => (close(), request.onDone()),
        () => undefined,
      );
      return;
    }
    removeMany.mutate(request.selection, {
      onSuccess: (result) => {
        notify.success(($) => $.actions.bulkSummary, {
          succeeded: result.succeeded.length,
          failed: result.failed.length,
          unconfirmed: result.unconfirmed.length,
        });
        close();
        request.onDone(result);
      },
      onError: () =>
        notify.error(($) => $.actions.failed, { label: t(($) => $.actions.deleteMany) }),
    });
  };
  const expected = request?.kind === "selection" ? String(request.count) : "";
  const ready = request === undefined || !needsTyping(request) || typed === expected;
  const dialog =
    request === undefined ? null : (
      <AlertDialog open onOpenChange={(open) => (open ? undefined : close())}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {request.kind === "record"
                ? copy?.title === undefined
                  ? t(($) => $.record.deleteTitle, { title: request.title })
                  : fillAction(copy.title, recordScope(request), labelOf)
                : t(($) => $.actions.deleteManyTitle, { count: request.count })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {request.kind === "record"
                ? copy?.body === undefined
                  ? t(($) => $.record.deleteBody)
                  : fillAction(copy.body, recordScope(request), labelOf)
                : (copy?.body ?? t(($) => $.actions.deleteManyBody))}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {needsTyping(request) ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={inputId} className="text-sm text-text-secondary">
                {t(($) => $.actions.typeToConfirm, { text: expected })}
              </label>
              <Input
                id={inputId}
                autoComplete="off"
                inputMode="numeric"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
              />
            </div>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel>{t(($) => $.form.cancel)}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={!ready || remove.isPending || removeMany.isPending}
              onClick={confirm}
            >
              {request.kind === "record" && copy?.submit !== undefined
                ? fillAction(copy.submit, recordScope(request), labelOf)
                : request.kind === "record"
                  ? label
                  : t(($) => $.record.delete)}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  return {
    askRecord: (id, title, onDone, record) =>
      setRequest({
        kind: "record",
        id,
        title,
        onDone,
        ...(record === undefined ? {} : { record }),
      }),
    askSelection: (selection, count, onDone) =>
      setRequest({ kind: "selection", selection, count, onDone }),
    dialog,
    label,
  };
}
