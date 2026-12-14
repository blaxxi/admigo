import { AdminError } from "@admigo/core";
import { useMemo } from "react";
import { translate, useTranslate } from "@/shared/i18n";
import type { MessageSelector, MessageValues } from "@/shared/i18n";
import { toast } from "@/shared/ui/ding";

type Translate = typeof translate;

export interface PromiseTexts {
  readonly loading: MessageSelector;
  readonly success: MessageSelector;
  readonly error: MessageSelector;
  readonly unconfirmed: MessageSelector;
}

export interface Progress {
  advance(done: number): void;
  finish(text: MessageSelector, detail?: string): void;
  fail(text: MessageSelector, detail?: string): void;
}

const SETTLED_DURATION_MS = 5000;
export const PERCENT = 100;

type Outcome = "silent" | "unconfirmed" | "failed";

function outcomeOf(error: unknown): Outcome {
  if (!(error instanceof AdminError)) return "failed";
  if (error.kind === "validation" || error.kind === "unauthorized") return "silent";
  return error.delivery === "sent" ? "unconfirmed" : "failed";
}

const SPOKEN_KINDS: ReadonlySet<AdminError["kind"]> = new Set([
  "conflict",
  "forbidden",
  "notFound",
  "validation",
]);
const BARE_STATUS = /^HTTP \d{3}$/;

export function serverReason(error: unknown): string | undefined {
  if (!(error instanceof AdminError)) return undefined;
  const reason = error.formError ?? (SPOKEN_KINDS.has(error.kind) ? error.message : undefined);
  const text = reason?.trim();
  return text === undefined || text === "" || BARE_STATUS.test(text) ? undefined : text;
}

function ratio(done: number, total: number): number {
  return total === 0 ? 1 : done / total;
}

export function notifier(word: Translate) {
  const count = (done: number, total: number): string =>
    word(($) => $.notifications.progress.count, { done, total });
  return {
    success(text: MessageSelector, values?: MessageValues): void {
      toast.success(word(text, values));
    },
    plain(text: string, link?: { readonly label: string; readonly run: () => void }): void {
      if (link === undefined) toast.success(text);
      else toast.success(text, { action: { label: link.label, onClick: link.run } });
    },
    error(text: MessageSelector, values?: MessageValues): void {
      toast.error(word(text, values));
    },
    failure(text: string, action?: { readonly label: string; readonly run: () => void }): void {
      if (action === undefined) toast.error(text);
      else toast.error(text, { action: { label: action.label, onClick: action.run } });
    },
    retry(text: MessageSelector, action: MessageSelector, run: () => void): void {
      toast.error(word(text), { action: { label: word(action), onClick: run } });
    },
    promise<T>(run: () => Promise<T>, texts: PromiseTexts, done?: string): Promise<T> {
      const success = done ?? word(texts.success);
      const failed = word(texts.error);
      const unconfirmed = word(texts.unconfirmed);
      const id = toast.loading(word(texts.loading));
      const pending = run();
      pending.then(
        () => {
          toast.update(id, { type: "success", title: success });
        },
        (error: unknown) => {
          const outcome = outcomeOf(error);
          if (outcome === "silent") toast.dismiss(id);
          else if (outcome === "unconfirmed")
            toast.update(id, { type: "warning", title: unconfirmed });
          else {
            const reason = serverReason(error);
            toast.update(id, {
              type: "error",
              title: failed,
              ...(reason === undefined ? {} : { description: reason }),
            });
          }
        },
      );
      return pending;
    },
    progress(text: MessageSelector, total: number, values?: MessageValues): Progress {
      const percent = total === PERCENT;
      const describe = (done: number) =>
        percent
          ? word(($) => $.notifications.progress.percent, { value: done / PERCENT })
          : count(done, total);
      const id = toast.loading(word(text, values), {
        progress: ratio(0, total),
        description: describe(0),
      });
      return {
        advance: (done) => {
          toast.update(id, { progress: ratio(done, total), description: describe(done) });
        },
        finish: (finished, detail) => {
          toast.update(id, {
            type: "success",
            title: word(finished, values),
            description: detail,
            progress: null,
            duration: SETTLED_DURATION_MS,
          });
        },
        fail: (failed, detail) => {
          toast.update(id, {
            type: "error",
            title: word(failed, values),
            description: detail,
            progress: null,
          });
        },
      };
    },
  };
}

export type Notify = ReturnType<typeof notifier>;

export const notify = notifier(translate);

export function useNotify(): Notify {
  const text = useTranslate();
  return useMemo(() => notifier(text), [text]);
}

export interface ToastOptions {
  readonly description?: string;
}

function show(type: "success" | "error" | "warning" | "info") {
  return (title: string, options: ToastOptions = {}): void => {
    toast[type](
      title,
      options.description === undefined ? {} : { description: options.description },
    );
  };
}

export const pageToast = {
  success: show("success"),
  error: show("error"),
  warning: show("warning"),
  info: show("info"),
};
