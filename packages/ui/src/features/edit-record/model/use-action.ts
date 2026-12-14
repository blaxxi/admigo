import { AdminError } from "@admigo/core";
import type { ActionDef, OperationDef } from "@admigo/core";
import { answerValue } from "./action-context";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { FormFailure } from "../ui/record-form";
import { keys, changedQueries, useAdmin, actionInput, failureOf } from "@/shared/api";
import { useLabel, useTranslate } from "@/shared/i18n";
import { useNavigateTo } from "@/entities/resource";
import { useActionDialogs, useShowResult } from "../ui/action-dialogs";
import type { Prompt } from "../ui/action-dialogs";
import type { FactItem } from "@/shared/ui/blocks";
import { ownConfirm } from "./confirm-copy";
import { formFields } from "./placement";
import { jobOf } from "./jobs";
import { fixedValues } from "./invoke-input";
import { failureText, refetchSoon, reloadLabel, reportFailure, settleAnswer } from "./settle";

export interface ActionInput {
  readonly path?: Readonly<Record<string, string | number>>;
  readonly query?: Readonly<Record<string, unknown>>;
  readonly body?: Readonly<Record<string, unknown>>;
}

export interface ActionConfirm {
  readonly title?: string;
  readonly body?: string;
  readonly confirmLabel?: string;
  readonly pendingLabel?: string;
  readonly typeToConfirm?: string;
  readonly tone?: "default" | "destructive";
  readonly closeOnError?: boolean;
  readonly facts?: readonly FactItem[];
  readonly factsLayout?: "rows" | "stacked";
}

export interface ActionFinished {
  readonly ok: boolean;
  readonly answer: unknown;
  readonly message?: string;
  readonly error?: AdminError;
}

export interface ActionFeedback {
  readonly ok: boolean;
  readonly message: string;
  readonly reload?: { readonly label: string; readonly run: () => void };
}

export interface ActionOptions {
  readonly confirm?: string | ActionConfirm | false;
  readonly success?: string | false | ((result: unknown) => string | false);
  readonly navigate?: string | ((result: unknown) => string | undefined);
  readonly onFinished?: (finished: ActionFinished) => void;
  readonly feedback?: "toast" | "inline";
  readonly onReload?: () => void;
  readonly result?: ActionDef["result"] | false;
}

export interface ActionState {
  readonly run: (input?: ActionInput) => Promise<unknown>;
  readonly pending: boolean;
  readonly error: Error | undefined;
  readonly feedback: ActionFeedback | undefined;
}

function configuredConfirm(
  operation: OperationDef | undefined,
  action: ActionDef | undefined,
): ActionConfirm | undefined {
  const own = ownConfirm(action?.confirm) ?? operation?.confirm;
  if (own === undefined) return undefined;
  const destructive = action?.destructive ?? operation?.caution === "destructive";
  return {
    title: own.title,
    tone: destructive ? "destructive" : "default",
    ...(own.facts === undefined ? {} : { facts: own.facts }),
    ...(own.factsLayout === undefined ? {} : { factsLayout: own.factsLayout }),
    ...(own.closeOnError === undefined ? {} : { closeOnError: own.closeOnError }),
    ...(own.body === undefined ? {} : { body: own.body }),
    ...(own.submit === undefined ? {} : { confirmLabel: own.submit }),
    ...(own.pending === undefined ? {} : { pendingLabel: own.pending }),
    ...(own.typeToConfirm === undefined ? {} : { typeToConfirm: own.typeToConfirm }),
  };
}

function confirmOf(
  operation: OperationDef | undefined,
  action: ActionDef | undefined,
  confirm: ActionOptions["confirm"],
): ActionConfirm | undefined {
  if (confirm === false) return undefined;
  if (typeof confirm === "string") return { title: confirm };
  if (confirm !== undefined) return confirm;
  const configured = configuredConfirm(operation, action);
  if (configured !== undefined) return configured;
  if (operation?.caution === undefined) return undefined;
  return { tone: operation.caution === "destructive" ? "destructive" : "default" };
}

function successOf(option: ActionOptions["success"], answer: unknown): string | false | undefined {
  return typeof option === "function" ? option(answer) : option;
}

const [ENDPOINTS] = keys.endpoints();

export type RunMode = "form" | "confirm" | "direct";

export interface Outcome {
  readonly ok: boolean;
  readonly answer: unknown;
  readonly failure?: FormFailure;
}

export interface OperationRun {
  readonly operation: OperationDef | undefined;
  readonly name: string;
  readonly execute: (input: ActionInput, mode: RunMode) => Promise<Outcome>;
  readonly describe: (error: unknown) => FormFailure;
  readonly reload: () => void;
  readonly pending: boolean;
  readonly error: Error | undefined;
  readonly feedback: ActionFeedback | undefined;
}

export function useOperationRun(operationId: string, options: ActionOptions = {}): OperationRun {
  const admin = useAdmin();
  const label = useLabel();
  const text = useTranslate();
  const client = useQueryClient();
  const navigateTo = useNavigateTo();
  const [feedback, setFeedback] = useState<ActionFeedback | undefined>(undefined);
  const operation = admin.config.operations.find((candidate) => candidate.id === operationId);
  const name = operation === undefined ? operationId : label.operation(operation);
  const inline = options.feedback === "inline";
  const showResult = useShowResult();
  const result =
    options.result === false
      ? undefined
      : (options.result ??
        admin.config.actions.find(
          (candidate) => candidate.operationId === operationId && candidate.result !== undefined,
        )?.result);
  const subject = admin.findResource(operation?.resource)?.def;
  const shows = showResult !== undefined && result !== undefined;
  const show = (answer: unknown) => {
    if (showResult !== undefined && result !== undefined)
      showResult({
        name,
        value: answerValue(answer, result.path),
        result,
        scope: { answer },
        ...(subject === undefined ? {} : { def: subject }),
      });
  };
  const mutation = useMutation({
    mutationFn: (input: ActionInput) => admin.invoke(operationId, input),
    onSuccess: () =>
      refetchSoon(operation, () =>
        operation?.resource === undefined
          ? client.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== ENDPOINTS })
          : client.invalidateQueries({ predicate: changedQueries(admin, operation.resource) }),
      ),
  });
  const describe = (error: unknown): FormFailure => {
    const failure = failureOf(operation, error, { label: name });
    return {
      message: failureText(failure, name, text),
      reload: failure.reload,
      ...(failure.reloadLabel === undefined ? {} : { reloadLabel: failure.reloadLabel }),
    };
  };
  const reload = () => {
    setFeedback(undefined);
    void client.invalidateQueries();
    options.onReload?.();
  };
  const execute = async (input: ActionInput, mode: RunMode): Promise<Outcome> => {
    setFeedback(undefined);
    let answer: unknown;
    try {
      answer = await mutation.mutateAsync(input);
    } catch (error) {
      if (mode === "form" && error instanceof AdminError && error.kind === "validation")
        throw error;
      if (error instanceof AdminError && error.kind === "unauthorized") {
        options.onFinished?.({ ok: false, answer: undefined });
        return { ok: false, answer: undefined };
      }
      const failure = failureOf(operation, error, { label: name });
      options.onFinished?.({
        ok: false,
        answer: undefined,
        ...(failure.message === undefined ? {} : { message: failure.message }),
        ...(failure.error === undefined ? {} : { error: failure.error }),
      });
      if (mode === "form") throw error;
      if (mode === "confirm") return { ok: false, answer: undefined, failure: describe(error) };
      if (inline)
        setFeedback({
          ok: false,
          message: failureText(failure, name, text),
          ...(failure.reload ? { reload: { label: reloadLabel(failure, text), run: reload } } : {}),
        });
      else reportFailure(failure, name, text, reload);
      return { ok: false, answer: undefined };
    }
    const followed = jobOf(answer) !== undefined;
    const shown = shows && !followed && !(answer instanceof Blob);
    const success = shown ? false : successOf(options.success, answer);
    if (shown) show(answer);
    if (inline && !followed && success !== false)
      setFeedback({
        ok: true,
        message: success ?? text(($) => $.actions.done, { label: name }),
      });
    settleAnswer(admin, operationId, answer, {
      name,
      text,
      success: inline ? false : success,
      onJobDone: (end) => {
        void client.invalidateQueries();
        if (end?.ok === true) show(end.answer);
        options.onFinished?.(
          end === undefined
            ? { ok: true, answer }
            : {
                ok: end.ok,
                answer: end.answer,
                ...(end.message === undefined ? {} : { message: end.message }),
              },
        );
      },
    });
    if (!followed) options.onFinished?.({ ok: true, answer });
    const to = typeof options.navigate === "function" ? options.navigate(answer) : options.navigate;
    if (to !== undefined) navigateTo(to);
    return { ok: true, answer };
  };
  return {
    operation,
    name,
    execute,
    describe,
    reload,
    pending: mutation.isPending,
    error: mutation.error ?? undefined,
    feedback,
  };
}

export interface ActionRunner extends Omit<ActionState, "run"> {
  readonly start: (inputOf: () => ActionInput) => Promise<unknown>;
}

export function useActionRunner(operationId: string, options: ActionOptions = {}): ActionRunner {
  const ask = useActionDialogs();
  const admin = useAdmin();
  const action = admin.config.actions.find((candidate) => candidate.operationId === operationId);
  const { operation, name, execute, describe, reload, pending, error, feedback } = useOperationRun(
    operationId,
    options,
  );
  const settled = (input: ActionInput): ActionInput => {
    const fixed = {
      ...actionInput(action?.input, { form: input.body ?? {} }),
      ...fixedValues(operation),
    };
    return Object.keys(fixed).length === 0
      ? input
      : { ...input, body: { ...input.body, ...fixed } };
  };
  const start = async (inputOf: () => ActionInput): Promise<unknown> => {
    const input = inputOf();
    const wanted = confirmOf(operation, action, options.confirm);
    const prompt: Prompt = {
      title: wanted?.title ?? name,
      confirmLabel: wanted?.confirmLabel ?? name,
      destructive: wanted?.tone === "destructive",
      ...(wanted?.body === undefined ? {} : { body: wanted.body }),
      ...(wanted?.pendingLabel === undefined ? {} : { pendingLabel: wanted.pendingLabel }),
      ...(wanted?.typeToConfirm === undefined ? {} : { typeToConfirm: wanted.typeToConfirm }),
      ...(operation?.acknowledge === undefined ? {} : { acknowledge: operation.acknowledge.label }),
      ...(wanted?.facts === undefined ? {} : { facts: wanted.facts }),
      ...(wanted?.factsLayout === undefined ? {} : { factsLayout: wanted.factsLayout }),
    };
    let answer: unknown;
    if (operation !== undefined && input.body === undefined && formFields(operation).length > 0) {
      const only = Object.values(input.path ?? {});
      await ask({
        kind: "form",
        prompt,
        operationId,
        ...(only.length === 1 && only[0] !== undefined ? { recordId: only[0] } : {}),
        describeError: describe,
        onReload: reload,
        run: async (values) => {
          answer = (await execute(settled({ ...inputOf(), body: values }), "form")).answer;
        },
      });
      return answer;
    }
    if (wanted === undefined && operation?.acknowledge === undefined)
      return (await execute(settled(input), "direct")).answer;
    await ask({
      kind: "confirm",
      prompt,
      onReload: reload,
      run: async () => {
        const outcome = await execute(
          settled(inputOf()),
          wanted?.closeOnError === true ? "direct" : "confirm",
        );
        answer = outcome.answer;
        return outcome.failure;
      },
    });
    return answer;
  };
  return { start, pending, error, feedback };
}

export function useAction(operationId: string, options: ActionOptions = {}): ActionState {
  const { start, ...state } = useActionRunner(operationId, options);
  return { ...state, run: (input = {}) => start(() => input) };
}
