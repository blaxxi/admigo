import { AdminError } from "@admigo/core";
import type { AdminResource, BulkResult, Id } from "@admigo/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigateTo } from "@/entities/resource";
import { keys, changedQueries, useAdmin, fillAction, failureOf, settledBy } from "@/shared/api";
import { useLabel, useTranslate } from "@/shared/i18n";
import { leaveTo, useNotify } from "@/shared/lib";
import { answerValue, redirectTarget } from "./action-context";
import type { ActionScope } from "@/shared/api";
import { jobOf } from "./jobs";
import { useScopeLabeler } from "./scope-label";
import { successSink, useOutcomeSinks } from "./outcome-sink";

import { invokeInput } from "./invoke-input";
import { refetchSoon, reportFailure, settleAnswer } from "./settle";
import type { ActionTarget } from "./invoke-input";
import type { PlacedAction } from "./placement";

type Body = Readonly<Record<string, unknown>>;

export interface RunVariables {
  readonly placed: PlacedAction;
  readonly target: ActionTarget;
  readonly values: Body;
  readonly scope?: ActionScope;
  readonly inline?: boolean;
}

export interface ActionAnswer {
  readonly placed: PlacedAction;
  readonly value: unknown;
  readonly scope: ActionScope;
}

function targetIds(target: ActionTarget): readonly Id[] {
  if (target.kind === "record") return [target.id];
  if (target.kind === "selection" && target.selection.kind === "ids") return target.selection.ids;
  return [];
}

export function asBulkResult(target: ActionTarget, error: unknown): BulkResult {
  const ids = targetIds(target);
  if (error === undefined) return { succeeded: ids, failed: [], unconfirmed: [] };
  const failure = error instanceof AdminError ? error : new AdminError("server", String(error));
  const entries = ids.map((id) => ({ id, error: failure }));
  return failure.delivery === "sent"
    ? { succeeded: [], failed: [], unconfirmed: entries }
    : { succeeded: [], failed: entries, unconfirmed: [] };
}

export function useInvalidate(resource: AdminResource): () => Promise<void> {
  const client = useQueryClient();
  const admin = useAdmin();
  const affected = changedQueries(admin, resource.def.name);
  const endpoint = keys.endpoints()[0];
  return () =>
    client.invalidateQueries({
      predicate: (query) => query.queryKey[0] === endpoint || affected(query),
    });
}

function leaveFor(url: string): void {
  leaveTo(url);
}

export function useRunAction(resource: AdminResource, onAnswer?: (answer: ActionAnswer) => void) {
  const admin = useAdmin();
  const label = useLabel();
  const invalidate = useInvalidate(resource);
  const open = useNavigateTo();
  const sinks = useOutcomeSinks();
  const text = useTranslate();
  const notify = useNotify();
  const labeler = useScopeLabeler();
  return useMutation({
    mutationFn: async ({
      placed,
      target,
      values,
      scope = {},
      inline = false,
    }: RunVariables): Promise<BulkResult> => {
      const name = label.operation(placed.action);
      const labelOf = labeler(
        resource.def,
        target.kind === "list" ? target.holder?.resource.def : undefined,
      );
      const input = invokeInput(placed.operation, target, values);
      const { redirect, result } = placed.action;
      const away = (answer?: unknown) =>
        redirect === undefined
          ? undefined
          : redirectTarget({
              operation: placed.operation,
              redirect,
              baseUrl: admin.config.dataSource.baseUrl,
              here: window.location.href,
              ...(input.path === undefined ? {} : { path: input.path }),
              ...(answer === undefined ? {} : { answer }),
            });
      if (redirect !== undefined && redirect.from === undefined) {
        const url = away();
        if (url === undefined) notify.error(($) => $.actions.failed, { label: name });
        else leaveFor(url);
        return asBulkResult(target, undefined);
      }
      let answer: unknown;
      let settled: string | undefined;
      try {
        answer = await admin.invoke(placed.operation.id, input);
      } catch (error) {
        settled = settledBy(placed.operation, error);
        if (settled === undefined) {
          if (error instanceof AdminError && error.kind === "validation") throw error;
          if (inline) throw error;
          reportFailure(failureOf(placed.operation, error, { ...scope, label: name }), name, text);
          return asBulkResult(target, error);
        }
      }
      if (redirect !== undefined) {
        const url = away(answer);
        if (url === undefined) notify.error(($) => $.actions.failed, { label: name });
        else leaveFor(url);
        return asBulkResult(target, undefined);
      }
      const delivered = answer instanceof Blob || jobOf(answer) !== undefined;
      if (settled === undefined && !delivered && result !== undefined && onAnswer !== undefined) {
        onAnswer({ placed, value: answerValue(answer, result.path), scope: { ...scope, answer } });
        return asBulkResult(target, undefined);
      }
      const message = placed.action.successMessage;
      const link = placed.action.successLink;
      const filled = { ...scope, answer };
      const sink = successSink(sinks, placed);
      settleAnswer(admin, placed.operation.id, answer, {
        ...(sink === undefined ? {} : { notice: (message: string) => sink({ ok: true, message }) }),
        name,
        text,
        success:
          settled ??
          (message === undefined || message === false
            ? message
            : fillAction(message, filled, labelOf)),
        ...(link === undefined
          ? {}
          : {
              link: {
                label: fillAction(link.label, filled, labelOf),
                run: () => open(fillAction(link.href, filled, labelOf)),
              },
            }),
        onJobDone: (end) => {
          void invalidate();
          if (end?.ok === true && result !== undefined && onAnswer !== undefined)
            onAnswer({
              placed,
              value: answerValue(end.answer, result.path),
              scope: { ...scope, answer: end.answer },
            });
        },
      });
      return asBulkResult(target, undefined);
    },
    onSettled: (_result, _error, { placed }) => refetchSoon(placed.operation, invalidate),
  });
}
