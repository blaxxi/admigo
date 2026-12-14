import { AdminError } from "@admigo/core";
import type { AdminResource, BulkResult, FieldDef, ResourceDef } from "@admigo/core";
import { AlertCircleIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useId, useRef, useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useTemplate } from "@/entities/resource";
import type { FormFailure } from "./record-form";
import { actionInput, useAdmin } from "@/shared/api";
import type { ActionScope } from "@/shared/api";
import { useFormat } from "@/shared/i18n";
import { notify } from "@/shared/lib";
import { Callout, Facts } from "@/shared/ui/blocks";
import { Alert, AlertDescription } from "@/shared/ui/reui";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Spinner,
} from "@/shared/ui/shadcn";
import {
  failedCheck,
  idempotencyValue,
  isAmbiguous,
  isConflict,
  reviewBody,
  reviewed,
  settleConflict,
  holds,
} from "../model/guard";
import { dialogWidth } from "../model/dialog-width";
import type { Reviewed } from "../model/guard";
import { invokeInput, PARENT_KEY } from "../model/invoke-input";
import type { ActionTarget } from "../model/invoke-input";
import type { PlacedAction } from "../model/placement";
import { useInvalidate, useRunAction } from "../model/use-run-action";
import type { ActionAnswer } from "../model/use-run-action";
import type { Prompt } from "./action-dialogs";
import { OperationFields } from "./operation-fields";

type Row = Readonly<Record<string, unknown>>;

class Stop extends Error {}

interface Step {
  readonly body: Row;
  readonly shown: Reviewed;
}

export interface GuardedPromptProps {
  readonly resource: AdminResource;
  readonly placed: PlacedAction;
  readonly target: ActionTarget;
  readonly scope: ActionScope;
  readonly prompt: Prompt;
  readonly values?: Row;
  readonly describe: (error: unknown) => FormFailure;
  readonly onAnswer: (answer: ActionAnswer) => void;
  readonly onDone?: (result: BulkResult) => void;
  readonly onClose: () => void;
  readonly onReload?: () => void;
}

function parentField(fields: readonly FieldDef[]): FieldDef {
  return {
    name: PARENT_KEY,
    type: "object",
    label: PARENT_KEY,
    nullable: true,
    readOnly: true,
    required: false,
    fields,
  };
}

function withFields(def: ResourceDef, shown: Reviewed): ResourceDef {
  return { ...def, fields: shown.fields };
}

type Review = PlacedAction["action"]["review"];
type Fill = (template: string | undefined, shown: Reviewed) => string | undefined;
type ShownFor = (body: Row, fresh: Row, found?: Row) => Reviewed;

interface ReviewTexts {
  readonly bodyFields: readonly FieldDef[];
  readonly shownFor: ShownFor;
  readonly text: Fill;
}

function useReviewTexts(
  resource: AdminResource,
  placed: PlacedAction,
  recordFields: readonly FieldDef[],
): ReviewTexts {
  const admin = useAdmin();
  const format = useFormat();
  const fill = useTemplate();
  const { action, operation } = placed;
  const variant = placed.templateLabel ?? action.label;
  const bodyFields = admin.operationForm(operation.id, { variant }).fields;
  const shownFor: ShownFor = (body, fresh, found) =>
    reviewed({
      review: action.review,
      record: fresh,
      body,
      recordFields,
      bodyFields: operation.body?.fields ?? bodyFields,
      currency: format.currency,
      ...(found === undefined ? {} : { found }),
    });
  const text: Fill = (template, shown) =>
    template === undefined
      ? undefined
      : fill(template, shown.values, { def: withFields(resource.def, shown), partial: true });
  return { bodyFields, shownFor, text };
}

interface SendOptions {
  readonly resource: AdminResource;
  readonly placed: PlacedAction;
  readonly current: ActionTarget;
  readonly scope: ActionScope;
  readonly record: Row | undefined;
  readonly texts: ReviewTexts;
  readonly describe: (error: unknown) => FormFailure;
  readonly onAnswer: (answer: ActionAnswer) => void;
  readonly onDone: ((result: BulkResult) => void) | undefined;
  readonly closed: () => void;
  readonly setLocked: (locked: boolean) => void;
}

function useGuardedSend({
  resource,
  placed,
  current,
  scope,
  record,
  texts: { shownFor, text },
  describe,
  onAnswer,
  onDone,
  closed,
  setLocked,
}: SendOptions): (body: Row) => Promise<string | undefined> {
  const { t } = useTranslation();
  const admin = useAdmin();
  const run = useRunAction(resource, onAnswer);
  const invalidate = useInvalidate(resource);
  const { action } = placed;
  const lockable = action.lockAfterAmbiguous ?? [];

  const resolve = async (body: Row, error: unknown): Promise<string | undefined> => {
    const conflict = action.conflict;
    const lookup = admin.config.operations.find((candidate) => candidate.id === conflict?.lookup);
    if (conflict === undefined || lookup === undefined) return describe(error).message;
    let answer: unknown;
    try {
      const query = actionInput(conflict.query, { ...scope, form: body });
      answer = await admin.invoke(lookup.id, invokeInput(lookup, current, query));
    } catch {
      void invalidate();
      setLocked(lockable.length > 0);
      return t(($) => $.actions.guard.unchecked);
    }
    const outcome = settleConflict(conflict, answer, body);
    if (outcome.kind === "found") {
      void invalidate();
      notify.plain(
        text(conflict.found, shownFor(body, record ?? {})) ?? t(($) => $.actions.guard.found),
      );
      onDone?.({ succeeded: [], failed: [], unconfirmed: [] });
      closed();
      return undefined;
    }
    if (outcome.kind === "mismatch") {
      void invalidate();
      return (
        text(conflict.mismatch, shownFor(body, record ?? {}, outcome.found)) ??
        t(($) => $.actions.guard.mismatch)
      );
    }
    const shown = shownFor(body, record ?? {});
    const unresolved = conflict.unresolved;
    if (unresolved !== undefined && holds(unresolved.when, shown.values)) {
      void invalidate();
      setLocked(lockable.length > 0);
      return text(unresolved.text, shown) ?? unresolved.text;
    }
    setLocked(false);
    return text(conflict.missing, shown) ?? describe(error).message;
  };

  return async (body: Row): Promise<string | undefined> => {
    try {
      const result = await run.mutateAsync({
        placed,
        target: current,
        values: body,
        scope: { ...scope, form: body },
        inline: true,
      });
      onDone?.(result);
      closed();
      return undefined;
    } catch (error) {
      if (isConflict(error) && action.conflict !== undefined) return resolve(body, error);
      if (isAmbiguous(error)) {
        void invalidate();
        setLocked(lockable.length > 0);
        return t(($) => $.actions.guard.ambiguous);
      }
      return describe(error).message;
    }
  };
}

interface ReviewPanelProps {
  readonly review: Review;
  readonly shown: Reviewed;
  readonly text: Fill;
  readonly prompt: Prompt;
  readonly failure: string | undefined;
  readonly sending: boolean;
  readonly onBack: () => void;
  readonly onConfirm: () => void;
}

function ReviewPanel({
  review,
  shown,
  text,
  prompt,
  failure,
  sending,
  onBack,
  onConfirm,
}: ReviewPanelProps): ReactElement {
  const { t } = useTranslation();
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const textId = useId();
  useEffect(() => {
    panel.current?.focus();
  }, []);
  const notices = (review?.notices ?? []).flatMap((notice) =>
    holds(notice.when, shown.values) ? [text(notice.text, shown) ?? notice.text] : [],
  );
  const facts = (review?.facts ?? []).map((fact) => ({
    label: fact.label,
    value: text(fact.value, shown) ?? "",
    ...(fact.aside === undefined ? {} : { aside: text(fact.aside, shown) ?? "" }),
  }));
  const confirmLabel = text(review?.submit, shown) ?? t(($) => $.actions.guard.confirm);
  const reviewTitle = text(review?.title, shown);
  const reviewText = text(reviewBody(review, shown.values), shown);
  return (
    <div
      ref={panel}
      role="group"
      tabIndex={-1}
      aria-labelledby={titleId}
      aria-describedby={reviewText === undefined ? undefined : textId}
      data-slot="action-review"
      className="flex flex-col gap-4 outline-none"
    >
      <DialogHeader>
        <DialogTitle id={titleId}>{reviewTitle ?? prompt.title}</DialogTitle>
        {reviewText === undefined ? null : (
          <DialogDescription id={textId}>{reviewText}</DialogDescription>
        )}
      </DialogHeader>
      {notices.map((notice) => (
        <Callout key={notice} tone="warning" title={notice} />
      ))}
      {facts.length === 0 ? null : (
        <Facts
          items={facts}
          label={reviewTitle ?? prompt.title}
          className="rounded-lg bg-fill-subtle px-3 py-2.5"
        />
      )}
      {failure === undefined ? null : (
        <Alert variant="destructive" data-slot="confirm-error">
          <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={1.5} />
          <AlertDescription>
            <p>{failure}</p>
          </AlertDescription>
        </Alert>
      )}
      <div className="flex items-center justify-end gap-2 pt-2">
        <Button type="button" variant="ghost" size="sm" disabled={sending} onClick={onBack}>
          {t(($) => $.actions.guard.back)}
        </Button>
        <Button
          type="button"
          size="sm"
          variant={prompt.destructive ? "destructive" : "default"}
          disabled={sending}
          onClick={onConfirm}
        >
          {sending ? <Spinner /> : null}
          {sending ? (prompt.pendingLabel ?? confirmLabel) : confirmLabel}
        </Button>
      </div>
    </div>
  );
}

function useSendOnce(send: (body: Row) => Promise<string | undefined>) {
  const sent = useRef(false);
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const [sending, setSending] = useState(false);
  const confirm = async (body: Row) => {
    if (sent.current) return;
    sent.current = true;
    setSending(true);
    setFailure(undefined);
    try {
      setFailure(await send(body));
    } finally {
      sent.current = false;
      setSending(false);
    }
  };
  const sendNow = async (body: Row) => {
    if (sent.current) return;
    sent.current = true;
    try {
      const failed = await send(body);
      if (failed !== undefined) throw new Stop(failed);
    } finally {
      sent.current = false;
    }
  };
  return { sending, failure, setFailure, confirm, sendNow };
}

function useSubject(resource: AdminResource, target: ActionTarget) {
  const holder = target.kind === "list" ? target.holder : undefined;
  const [record, setRecord] = useState<Row | undefined>(
    target.kind === "record"
      ? target.record
      : holder?.record === undefined
        ? undefined
        : { [PARENT_KEY]: holder.record },
  );
  const recordFields =
    holder === undefined
      ? resource.def.fields
      : [...resource.def.fields, parentField(holder.resource.def.fields)];
  return { record, setRecord, recordFields };
}

async function freshSubject(
  admin: ReturnType<typeof useAdmin>,
  resource: AdminResource,
  target: ActionTarget,
  stale: string,
): Promise<Row | undefined> {
  const holder = target.kind === "list" ? target.holder : undefined;
  try {
    if (target.kind === "record" && target.parent === undefined) {
      return { ...(await admin.resource(resource.def.name).get(target.id)) };
    }
    if (holder !== undefined) return { [PARENT_KEY]: await holder.resource.get(holder.id) };
  } catch {
    throw new Stop(stale);
  }
  return undefined;
}

export function GuardedPrompt({
  resource,
  placed,
  target,
  scope,
  prompt,
  values,
  describe,
  onAnswer,
  onDone,
  onClose,
  onReload,
}: GuardedPromptProps): ReactElement {
  const { t } = useTranslation();
  const admin = useAdmin();
  const { action, operation } = placed;
  const review = action.review;
  const variant = placed.templateLabel ?? action.label;
  const [key] = useState(() => idempotencyValue(action.idempotencyKey));
  const { record, setRecord, recordFields } = useSubject(resource, target);
  const [step, setStep] = useState<Step | undefined>(undefined);
  const [locked, setLocked] = useState(false);
  const [returned, setReturned] = useState(0);
  const form = useRef<HTMLDivElement>(null);
  const current: ActionTarget =
    target.kind === "record" && record !== undefined ? { ...target, record } : target;
  const texts = useReviewTexts(resource, placed, recordFields);
  const { bodyFields, shownFor, text } = texts;
  const lockable = action.lockAfterAmbiguous ?? [];
  const closed = () => {
    setStep(undefined);
    onClose();
  };
  const send = useGuardedSend({
    resource,
    placed,
    current,
    scope,
    record,
    texts,
    describe,
    onAnswer,
    onDone,
    closed,
    setLocked,
  });
  const { sending, failure, setFailure, confirm, sendNow } = useSendOnce(send);

  useEffect(() => {
    if (returned === 0) return;
    form.current
      ?.querySelector<HTMLElement>("input:not([disabled]), textarea:not([disabled])")
      ?.focus();
  }, [returned]);

  const bodyOf = (typed: Row): Row => ({
    ...typed,
    ...actionInput(action.input, { ...scope, form: typed }),
    ...(key === undefined || action.idempotencyKey === undefined
      ? {}
      : { [action.idempotencyKey.field]: key }),
  });

  const toReview = async (typed: Row) => {
    const body = bodyOf(typed);
    if (review === undefined) {
      await sendNow(body);
      return;
    }
    const loaded =
      review.fresh === false
        ? undefined
        : await freshSubject(
            admin,
            resource,
            target,
            t(($) => $.actions.guard.stale),
          );
    if (loaded !== undefined) setRecord(loaded);
    const shown = shownFor(body, loaded ?? record ?? {});
    const check = failedCheck(review, shown.values);
    if (check !== undefined) {
      const message = text(check.message, shown) ?? check.message;
      if (check.field !== undefined && bodyFields.some((field) => field.name === check.field))
        throw new AdminError("validation", message, { fieldErrors: { [check.field]: [message] } });
      throw new Stop(message);
    }
    setFailure(undefined);
    setStep({ body, shown });
  };

  const describeError = (error: unknown): FormFailure =>
    error instanceof Stop ? { message: error.message, reload: false } : describe(error);
  return (
    <Dialog open onOpenChange={(open) => (open || sending ? undefined : closed())}>
      <DialogContent
        className={dialogWidth(operation)}
        data-slot="guarded-action"
        data-step={step === undefined ? "form" : "review"}
      >
        {step === undefined ? (
          <DialogHeader>
            <DialogTitle>{prompt.title}</DialogTitle>
            {prompt.body === undefined ? null : (
              <DialogDescription>{prompt.body}</DialogDescription>
            )}
          </DialogHeader>
        ) : null}
        <div ref={form} hidden={step !== undefined} data-slot="guarded-form">
          <OperationFields
            operationId={operation.id}
            variant={variant}
            {...(target.kind === "record" ? { recordId: target.id } : {})}
            {...(values === undefined ? {} : { values })}
            {...(record === undefined ? {} : { subject: record })}
            locked={locked ? lockable : []}
            lockedHint={locked ? t(($) => $.actions.guard.locked) : undefined}
            submitLabel={
              review === undefined ? prompt.confirmLabel : t(($) => $.actions.guard.review)
            }
            pendingLabel={prompt.pendingLabel}
            destructive={review === undefined && prompt.destructive}
            onCancel={closed}
            describeError={describeError}
            onReload={onReload}
            onSubmit={toReview}
          />
        </div>
        {step === undefined ? null : (
          <ReviewPanel
            review={review}
            shown={step.shown}
            text={text}
            prompt={prompt}
            failure={failure}
            sending={sending}
            onBack={() => {
              setStep(undefined);
              setFailure(undefined);
              setReturned((count) => count + 1);
            }}
            onConfirm={() => void confirm(step.body)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
