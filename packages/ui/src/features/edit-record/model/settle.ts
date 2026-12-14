import type { Admin, OperationDef } from "@admigo/core";
import type { useTranslate } from "@/shared/i18n";
import { notifier, notify, pageToast } from "@/shared/lib";
import type { ActionFailure } from "@/shared/api";
import { deliverFile } from "./file-answer";
import { followJob, jobOf } from "./jobs";
import type { JobEnd } from "./jobs";

export type Translate = ReturnType<typeof useTranslate>;

export interface Settling {
  readonly name: string;
  readonly success: string | false | undefined;
  readonly link?: { readonly label: string; readonly run: () => void };
  readonly notice?: (message: string) => void;
  readonly onJobDone: (end: JobEnd | undefined) => unknown;
  readonly text: Translate;
}

export function settleAnswer(
  admin: Admin,
  operationId: string,
  answer: unknown,
  { name, success, link, notice, onJobDone, text }: Settling,
): void {
  if (answer instanceof Blob) deliverFile(answer, name);
  const job = jobOf(answer);
  if (job !== undefined) {
    void followJob(admin, operationId, job, name, notifier(text)).then(onJobDone);
    return;
  }
  if (success === false || success?.trim() === "") return;
  const message = success ?? text(($) => $.actions.done, { label: name });
  if (notice !== undefined && link === undefined) notice(message);
  else notify.plain(message, link);
}

export function refetchSoon(
  operation: OperationDef | undefined,
  refetch: () => Promise<unknown>,
): Promise<unknown> {
  for (const delay of operation?.refetchAfter ?? []) {
    if (delay > 0) window.setTimeout(() => void refetch(), delay);
  }
  return refetch();
}

export function reloadLabel(failure: ActionFailure, text: Translate): string {
  return failure.reloadLabel ?? text(($) => $.actions.reload);
}

export function failureText(failure: ActionFailure, name: string, text: Translate): string {
  return failure.message ?? text(($) => $.actions.failed, { label: name });
}

export function reportFailure(
  failure: ActionFailure,
  name: string,
  text: Translate,
  reload?: () => void,
): void {
  if (failure.mapped) {
    notify.failure(
      failureText(failure, name, text),
      failure.reload && reload !== undefined
        ? { label: reloadLabel(failure, text), run: reload }
        : undefined,
    );
    return;
  }
  const title = text(($) => (failure.unconfirmed ? $.actions.unconfirmed : $.actions.failed), {
    label: name,
  });
  pageToast.error(title, failure.message === undefined ? {} : { description: failure.message });
}
