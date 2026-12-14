import type { AdminResource, BulkResult } from "@admigo/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useTemplate } from "@/entities/resource";
import { useCurrentUser } from "@/entities/session";
import { useAdmin, actionInput, fillAction, failureOf, scopeValues } from "@/shared/api";
import { useLabel, useTranslate } from "@/shared/i18n";
import { prefill } from "../model/action-context";
import type { ActionFailure, ActionScope } from "@/shared/api";
import { invokeInput, PARENT_KEY } from "../model/invoke-input";
import type { ActionTarget } from "../model/invoke-input";
import { opensDialog } from "../model/placement";
import type { PlacedAction } from "../model/placement";
import { ownConfirm } from "../model/confirm-copy";
import { usePageInput } from "../model/page-input";
import { useScopeLabel } from "../model/scope-label";
import { failureSink, successSink, useOutcomeSinks } from "../model/outcome-sink";
import type { FailureSink } from "../model/outcome-sink";
import { failureText, reloadLabel, reportFailure } from "../model/settle";
import type { Translate } from "../model/settle";
import { useInvalidate, useRunAction } from "../model/use-run-action";
import type { ActionAnswer } from "../model/use-run-action";
import { ConfirmPrompt, FormPrompt, useShowResult } from "./action-dialogs";
import { GuardedPrompt } from "./guarded-prompt";
import { isGuarded } from "../model/guard";
import { EmbeddedItemList } from "./embedded-items";
import { ResultDialog } from "./result-dialog";
import type { ShownResult } from "./result-dialog";
import type { Prompt } from "./action-dialogs";

type Values = Readonly<Record<string, unknown>>;

const PATH_SCOPE = "$path";

interface Pending {
  readonly placed: PlacedAction;
  readonly target: ActionTarget;
  readonly onDone?: (result: BulkResult) => void;
  readonly form?: Values;
}

export type LaunchOrigin = "click" | "link";

export interface ActionLauncher {
  readonly launch: (
    placed: PlacedAction,
    target: ActionTarget,
    onDone?: (result: BulkResult) => void,
    form?: Values,
    origin?: LaunchOrigin,
  ) => void;
  readonly dialog: ReactElement | null;
  readonly running: boolean;
  readonly open: boolean;
}

function scopeOf(
  target: ActionTarget | undefined,
  form: Values | undefined,
  user: Values | undefined,
  page: Values | undefined,
): ActionScope {
  const held = target?.kind === "list" ? target.holder?.record : undefined;
  const record =
    target?.kind === "record"
      ? target.record
      : held === undefined
        ? undefined
        : { [PARENT_KEY]: held };
  return {
    ...(page === undefined ? {} : { page }),
    ...(record === undefined ? {} : { record }),
    ...(form === undefined ? {} : { form }),
    ...(user === undefined ? {} : { me: user }),
  };
}

function sinkFailure(
  sink: FailureSink,
  failure: ActionFailure,
  name: string,
  text: Translate,
  reload?: () => void,
): void {
  sink({
    ok: false,
    message: failureText(failure, name, text),
    ...(failure.reload && reload !== undefined
      ? { reload: { label: reloadLabel(failure, text), run: reload } }
      : {}),
  });
}

function usePreview(pending: Pending, scope: ActionScope) {
  const admin = useAdmin();
  const operationId = pending.placed.action.confirm?.preview;
  const values = actionInput(pending.placed.action.input, scope);
  const operation =
    operationId === undefined
      ? undefined
      : admin.config.operations.find((candidate) => candidate.id === operationId);
  return useQuery({
    queryKey: ["$action-preview", operationId ?? null, pending.target, values],
    queryFn: () =>
      operation === undefined
        ? Promise.resolve(undefined)
        : admin.invoke(operation.id, invokeInput(operation, pending.target, values)),
    enabled: operation !== undefined,
    retry: false,
    staleTime: 0,
  });
}

function usePrompt(
  resource: AdminResource,
  pending: Pending,
  scope: ActionScope,
): Prompt & { readonly waiting: boolean } {
  const { t, i18n } = useTranslation();
  const label = useLabel();
  const fill = useTemplate();
  const labelOf = useScopeLabel(
    resource.def,
    pending.target.kind === "list" ? pending.target.holder?.resource.def : undefined,
  );
  const preview = usePreview(pending, scope);
  const { action } = pending.placed;
  const confirm = action.confirm;
  const name = label.operation(action);
  const filled: ActionScope = { ...scope, preview: preview.data };
  const titled = pending.placed.needsForm ? ownConfirm(confirm) : confirm;
  const { worded } = pending.placed;
  const title =
    worded !== undefined
      ? worded.title
      : titled === undefined
        ? name
        : titled.titleTranslation !== undefined && i18n.exists(titled.titleTranslation.key)
          ? t(titled.titleTranslation.key, {
              ...titled.titleTranslation.params,
              defaultValue: titled.title,
            })
          : fillAction(titled.title, filled, labelOf);
  const body = preview.isFetching
    ? t(($) => $.actions.previewing)
    : worded !== undefined
      ? worded.body
      : confirm?.body === undefined
        ? undefined
        : fillAction(confirm.body, filled, labelOf);
  return {
    title,
    confirmLabel:
      worded?.submit ??
      (confirm?.submit === undefined ? name : fillAction(confirm.submit, filled, labelOf)),
    destructive: action.destructive,
    waiting: preview.isFetching,
    ...(body === undefined ? {} : { body }),
    ...(confirm?.pending === undefined
      ? {}
      : { pendingLabel: fillAction(confirm.pending, filled, labelOf) }),
    ...(confirm?.typeToConfirm === undefined ? {} : { typeToConfirm: confirm.typeToConfirm }),
    ...(pending.placed.operation.acknowledge === undefined
      ? {}
      : { acknowledge: pending.placed.operation.acknowledge.label }),
    ...(confirm?.factsLayout === undefined ? {} : { factsLayout: confirm.factsLayout }),
    ...(confirm?.facts === undefined
      ? {}
      : {
          facts: confirm.facts.map((fact) => {
            const scope = scopeValues(filled);
            const options = { def: resource.def, partial: true };
            const aside = fact.aside === undefined ? undefined : fill(fact.aside, scope, options);
            return {
              label: fact.label,
              value: fill(fact.value, scope, options) ?? "",
              ...(aside === undefined || aside === "" ? {} : { aside }),
            };
          }),
        }),
  };
}

function PendingDialog({
  resource,
  pending,
  scope,
  onClose,
  onAnswer,
}: {
  readonly resource: AdminResource;
  readonly pending: Pending;
  readonly scope: ActionScope;
  readonly onClose: () => void;
  readonly onAnswer: (answer: ActionAnswer) => void;
}): ReactElement {
  const admin = useAdmin();
  const label = useLabel();
  const text = useTranslate();
  const run = useRunAction(resource, onAnswer);
  const sink = failureSink(useOutcomeSinks(), pending.placed);
  const invalidate = useInvalidate(resource);
  const [current, setCurrent] = useState<ActionTarget>(pending.target);
  const fresh: ActionScope =
    current.kind === "record" && current.record !== undefined
      ? { ...scope, record: current.record }
      : scope;
  const { waiting, ...prompt } = usePrompt(resource, pending, fresh);
  const { action } = pending.placed;
  const name = label.operation(action);
  const describe = (error: unknown) => {
    const failure = failureOf(pending.placed.operation, error, { ...fresh, label: name });
    return {
      message: failureText(failure, name, text),
      reload: failure.reload,
      ...(failure.reloadLabel === undefined ? {} : { reloadLabel: failure.reloadLabel }),
      ...(failure.field === undefined ? {} : { field: failure.field }),
    };
  };
  const reload = () => {
    void invalidate();
    if (current.kind !== "record") return;
    void admin
      .resource(resource.def.name)
      .get(current.id)
      .then((record) => setCurrent({ ...current, record }));
  };
  const submit = async (values: Values) => {
    const form = pending.placed.needsForm ? values : pending.form;
    const filled: ActionScope = { ...fresh, ...(form === undefined ? {} : { form }) };
    const result = await run.mutateAsync({
      placed: pending.placed,
      target: current,
      values: { ...values, ...actionInput(action.input, filled) },
      scope: filled,
      inline: current.kind !== "selection",
    });
    pending.onDone?.(result);
  };
  const variant = pending.placed.templateLabel ?? action.label;
  const record = pending.target.kind === "record" ? pending.target.record : undefined;
  const fields = admin.operationForm(pending.placed.operation.id, { variant }).fields;
  const values = { ...prefill(fields, record), ...prefill(fields, pending.form) };
  if (pending.placed.needsForm && isGuarded(action))
    return (
      <GuardedPrompt
        resource={resource}
        placed={pending.placed}
        target={current}
        scope={fresh}
        prompt={prompt}
        values={values}
        describe={describe}
        onAnswer={onAnswer}
        {...(pending.onDone === undefined ? {} : { onDone: pending.onDone })}
        onClose={onClose}
        onReload={reload}
      />
    );
  if (!pending.placed.needsForm) {
    return (
      <ConfirmPrompt
        prompt={prompt}
        busy={run.isPending || waiting}
        onConfirm={() =>
          submit({}).then(
            () => undefined,
            (error: unknown) => {
              const failure = failureOf(pending.placed.operation, error, { ...fresh, label: name });
              if (sink !== undefined) {
                sinkFailure(sink, failure, name, text, reload);
                return undefined;
              }
              if (action.confirm?.closeOnError !== true) return describe(error);
              reportFailure(failure, name, text, reload);
              return undefined;
            },
          )
        }
        onClose={onClose}
        onReload={reload}
      />
    );
  }
  const listed = resource.def.fields.find((field) => field.name === pending.placed.action.items);
  return (
    <FormPrompt
      prompt={prompt}
      {...(listed === undefined || record === undefined
        ? {}
        : { after: <EmbeddedItemList resource={resource} field={listed} record={record} /> })}
      operationId={pending.placed.operation.id}
      variant={variant}
      values={values}
      {...(record === undefined ? {} : { subject: record })}
      scope={{ [PATH_SCOPE]: invokeInput(pending.placed.operation, pending.target, {}).path ?? {} }}
      {...(pending.target.kind === "record" ? { recordId: pending.target.id } : {})}
      onSubmit={submit}
      onClose={onClose}
      describeError={describe}
      onReload={reload}
    />
  );
}

export function useActionLauncher(resource: AdminResource): ActionLauncher {
  const label = useLabel();
  const text = useTranslate();
  const [pending, setPending] = useState<Pending | undefined>(undefined);
  const [answer, setAnswer] = useState<ShownResult | undefined>(undefined);
  const host = useShowResult();
  const onAnswer = (answered: ActionAnswer) =>
    (host ?? setAnswer)({
      name: label.operation(answered.placed.action),
      value: answered.value,
      result: answered.placed.action.result ?? {},
      def: resource.def,
      scope: answered.scope,
    });
  const user = useCurrentUser();
  const me = user === undefined ? undefined : { ...user };
  const page = usePageInput();
  const scope = scopeOf(pending?.target, pending?.form, me, page);
  const run = useRunAction(resource, onAnswer);
  const sinks = useOutcomeSinks();
  const close = () => setPending(undefined);
  const launch: ActionLauncher["launch"] = (placed, target, onDone, form, origin = "click") => {
    if (placed.disabled) return;
    const sink = failureSink(sinks, placed);
    sink?.(undefined);
    successSink(sinks, placed)?.(undefined);
    if (origin === "link" || opensDialog(placed)) {
      setPending({
        placed,
        target,
        ...(onDone === undefined ? {} : { onDone }),
        ...(form === undefined ? {} : { form }),
      });
      return;
    }
    const direct = scopeOf(target, form, me, page);
    void run
      .mutateAsync({
        placed,
        target,
        values: actionInput(placed.action.input, direct),
        scope: direct,
        inline: sink !== undefined,
      })
      .then(
        (result) => onDone?.(result),
        (error: unknown) => {
          const name = label.operation(placed.action);
          const failure = failureOf(placed.operation, error, { ...direct, label: name });
          if (sink === undefined) reportFailure(failure, name, text);
          else sinkFailure(sink, failure, name, text);
        },
      );
  };
  const dialog =
    answer !== undefined ? (
      <ResultDialog shown={answer} onClose={() => setAnswer(undefined)} />
    ) : pending === undefined ? null : (
      <PendingDialog
        resource={resource}
        pending={pending}
        scope={scope}
        onClose={close}
        onAnswer={onAnswer}
      />
    );
  return { launch, dialog, running: run.isPending, open: dialog !== null };
}
