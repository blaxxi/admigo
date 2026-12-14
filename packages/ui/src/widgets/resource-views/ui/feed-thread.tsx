import { isRecord } from "@admigo/core/primitives";
import { SentIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { formatForDisplay } from "@tanstack/react-hotkeys";
import { useEffect, useId, useRef, useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useCreateFailure, useCreateRecord } from "@/features/edit-record";
import { Cell, listQuery } from "@/entities/resource";
import type { EventPlan } from "@/entities/resource";
import { Button, FieldError, Kbd, Textarea } from "@/shared/ui/shadcn";
import type { Row, ViewContext } from "../model/use-view";
import { SEND_SHORTCUT } from "./feed-view";
import { Related } from "./feed-item";

export function Reply({
  view,
  plan,
  row,
  focusKey,
  className,
}: {
  readonly view: ViewContext;
  readonly plan: EventPlan;
  readonly row: Row;
  readonly focusKey: number;
  readonly className?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const create = useCreateRecord(view.resource);
  const refused = useCreateFailure(view.def);
  const errorId = useId();
  const [text, setText] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const { def } = view;
  useEffect(() => {
    if (focusKey > 0) box.current?.focus();
  }, [focusKey]);
  const parent = plan.parent;
  const body = plan.body;
  if (!def.operations.create || parent === undefined || body === undefined) return null;
  if (plan.person === undefined) return null;
  const value = row[parent.name];
  const parentId: unknown = isRecord(value) ? value["id"] : value;
  if (typeof parentId !== "string" && typeof parentId !== "number") return null;
  const send = () => {
    const message = text.trim();
    if (message === "" || create.isPending) return;
    const data = { [parent.name]: parentId, [body.name]: message };
    refused.clear();
    create.mutate(
      { data },
      { onSuccess: () => setText(""), onError: (error) => refused.report(error, data) },
    );
  };
  return (
    <form
      data-slot="feed-reply"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
      className={className ?? "flex flex-col gap-2 border-t border-border p-(--gutter)"}
    >
      <Textarea
        ref={box}
        value={text}
        rows={2}
        aria-label={t(($) => $.views.feed.reply)}
        placeholder={t(($) => $.views.feed.replyPlaceholder)}
        aria-invalid={refused.invalid(body.name) || undefined}
        aria-describedby={refused.failure === undefined ? undefined : errorId}
        onChange={(event) => {
          setText(event.target.value);
          refused.clear();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            send();
          }
        }}
        className="min-h-16 resize-none"
      />
      {refused.failure === undefined ? null : (
        <FieldError id={errorId} className="text-xs">
          {refused.failure.message}
        </FieldError>
      )}
      <div className="flex items-center justify-end gap-2">
        <span className="text-xs text-text-tertiary max-sm:hidden">
          <Kbd>{formatForDisplay(SEND_SHORTCUT)}</Kbd>
        </span>
        <Button type="submit" size="sm" disabled={text.trim() === "" || create.isPending}>
          <HugeiconsIcon icon={SentIcon} strokeWidth={1.5} />
          {t(($) => $.views.feed.send)}
        </Button>
      </div>
    </form>
  );
}

const THREAD_LIMIT = 50;

export function parentKey(plan: EventPlan, row: Row): string | number | undefined {
  if (plan.parent === undefined) return undefined;
  const value = row[plan.parent.name];
  const key: unknown = isRecord(value) ? value["id"] : value;
  return typeof key === "string" || typeof key === "number" ? key : undefined;
}

export function Thread({
  view,
  plan,
  row,
  heading = true,
}: {
  readonly view: ViewContext;
  readonly plan: EventPlan;
  readonly row: Row;
  readonly heading?: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const { def } = view;
  const key = parentKey(plan, row);
  const parent = plan.parent;
  const body = plan.body;
  const time = plan.time;
  const thread = useQuery({
    ...listQuery(view.resource, {
      filters: parent === undefined ? [] : [{ field: parent.name, op: "eq", value: key ?? "" }],
      sort: time === undefined ? [] : [{ field: time.name, dir: "asc" }],
      page: { kind: "offset", page: 1, perPage: THREAD_LIMIT },
    }),
    enabled: parent !== undefined && key !== undefined && def.operations.list,
  });
  if (parent === undefined || body === undefined || key === undefined) return null;
  const own = row[def.idField] !== undefined;
  const messages = thread.data?.items ?? (own ? [row] : []);
  const currentId = own ? view.idOf(row) : undefined;
  return (
    <section aria-label={t(($) => $.views.feed.threadLabel)} className="flex flex-col gap-3">
      {heading ? (
        <div className="flex min-w-0 items-center gap-2 text-sm text-text-secondary">
          <Cell def={def} field={parent} record={row} />
        </div>
      ) : null}
      <ol className="flex flex-col gap-1">
        {messages.map((message) => {
          const id = view.idOf(message);
          const text = message[body.name];
          return (
            <li
              key={id}
              data-current={id === currentId ? "" : undefined}
              className="flex flex-col gap-1 rounded-md px-2.5 py-2 data-current:bg-fill-subtle"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex min-w-0 flex-1">
                  <Related view={view} field={plan.person} row={message} size={24} />
                </span>
                {time === undefined ? null : (
                  <span className="shrink-0 text-xs text-text-tertiary">
                    <Cell def={def} field={time} record={message} />
                  </span>
                )}
              </div>
              {typeof text === "string" ? (
                <p className="ps-8 text-sm/6 whitespace-pre-wrap text-text">{text}</p>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
