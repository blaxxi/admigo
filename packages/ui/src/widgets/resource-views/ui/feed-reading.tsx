import { isRecord, labelFromName } from "@admigo/core/primitives";
import type { AdminResource, FieldDef } from "@admigo/core";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight01Icon, Mail01Icon, MailOpen01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  useRecord,
  Cell,
  eventSubject,
  eventTarget,
  payloadDetails,
  RelationCell,
  relationResource,
  ResourceIcon,
  useRecordFace,
  recordFields,
} from "@/entities/resource";
import type { EventPlan, EventTarget } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { ROUTE_PATHS } from "@/shared/config";
import { useRecordPreview } from "@/shared/ui/record-preview";
import { useLabel } from "@/shared/i18n";
import {
  Button,
  buttonVariants,
  Kbd,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/shadcn";
import type { ReadMarks } from "../model/feed";
import type { QuickEdit } from "../model/use-quick-edit";
import type { Row, ViewContext } from "../model/use-view";
import { QuickField } from "./quick-field";
import { Reply, Thread, parentKey } from "./feed-thread";
import { EventLine, Heading, Related } from "./feed-item";

export function Details({
  view,
  plan,
  field,
  row,
}: {
  readonly view: ViewContext;
  readonly plan: EventPlan;
  readonly field: FieldDef;
  readonly row: Row;
}): ReactElement | null {
  const admin = useAdmin();
  const names = admin.resources.map((resource) => resource.def.name);
  const details = payloadDetails(view.def, plan, row, names, field);
  if (details.length === 0) return null;
  return (
    <span className="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
      {details.map((detail) => {
        const resource = detail.kind === "record" ? view.find(detail.resource) : undefined;
        return (
          <span key={detail.key} className="inline-flex min-w-0 items-center gap-1 text-sm">
            <span className="text-text-tertiary">{labelFromName(detail.key)}</span>
            {detail.kind === "text" ? (
              <span className="truncate text-text">{String(detail.value)}</span>
            ) : resource === undefined ? null : (
              <RelationCell resource={resource} value={detail.id} />
            )}
          </span>
        );
      })}
    </span>
  );
}

function FieldValue({
  view,
  plan,
  field,
  row,
  edit,
}: {
  readonly view: ViewContext;
  readonly plan: EventPlan;
  readonly field: FieldDef;
  readonly row: Row;
  readonly edit: QuickEdit;
}): ReactElement | null {
  const value = row[field.name];
  if (field.type === "json" && isRecord(value)) {
    return <Details view={view} plan={plan} field={field} row={row} />;
  }
  return (
    <QuickField def={view.def} field={field} row={row} edit={edit}>
      <Cell def={view.def} field={field} record={row} />
    </QuickField>
  );
}

function SubjectText({
  resource,
  id,
}: {
  readonly resource: AdminResource;
  readonly id: string | number;
}): ReactElement | null {
  const { record } = useRecord(resource, id);
  const text = resource.def.fields.find((field) => field.type === "text");
  const value = text === undefined || record === undefined ? undefined : record[text.name];
  if (typeof value !== "string" || value === "") return null;
  return (
    <blockquote
      data-slot="feed-subject"
      className="max-w-prose border-s-2 border-border ps-3 text-sm/6 whitespace-pre-wrap text-text"
    >
      {value}
    </blockquote>
  );
}

interface ShownTarget {
  readonly subject: EventTarget | undefined;
  readonly target: EventTarget | undefined;
  readonly shown: EventTarget | undefined;
}

function shownTarget(view: ViewContext, plan: EventPlan, row: Row, names: readonly string[]) {
  const subject = eventSubject(view.def, plan, row, names);
  const found = eventTarget(view.def, plan, row, names);
  const broad = plan.parent === undefined ? undefined : relationResource(plan.parent);
  const target = subject !== undefined && found?.resource === broad ? undefined : found;
  return { subject, target, shown: target ?? subject } satisfies ShownTarget;
}

export interface EventTargetSlot {
  readonly resource: AdminResource;
  readonly id: string | number;
}

export function EventContext({
  view,
  plan,
  row,
  renderTarget,
}: {
  readonly view: ViewContext;
  readonly plan: EventPlan;
  readonly row: Row;
  readonly renderTarget?: (target: EventTargetSlot) => ReactNode;
}): ReactElement | null {
  const { t } = useTranslation();
  const label = useLabel();
  const admin = useAdmin();
  const preview = useRecordPreview();
  const names = admin.resources.map((resource) => resource.def.name);
  const { subject, target, shown } = shownTarget(view, plan, row, names);
  const subjectResource = subject === undefined ? undefined : view.find(subject.resource);
  const shownResource = shown === undefined ? undefined : view.find(shown.resource);
  const subjectText =
    subject !== undefined && target !== undefined && subjectResource !== undefined ? (
      <SubjectText resource={subjectResource} id={subject.id} />
    ) : null;
  if (renderTarget !== undefined)
    return (
      <>
        {subjectText}
        {shown === undefined || shownResource === undefined
          ? null
          : renderTarget({ resource: shownResource, id: shown.id })}
      </>
    );
  return (
    <>
      {subjectText}
      {shown === undefined || shownResource === undefined || preview === undefined ? null : (
        <aside
          data-slot="feed-context"
          aria-label={label.resourceOne(shownResource.def) ?? label.resource(shownResource.def)}
          className="-mx-(--gutter) flex min-w-0 flex-col overflow-x-clip border-t border-border"
        >
          <header className="flex min-w-0 items-center gap-2 px-(--gutter) pt-3">
            <ResourceIcon def={shownResource.def} className="size-4 text-icon" />
            <h3 className="min-w-0 flex-1 truncate text-sm font-medium text-text-secondary">
              {label.resourceOne(shownResource.def) ?? label.resource(shownResource.def)}
            </h3>
            {shownResource.def.operations.get ? (
              <Link
                to={ROUTE_PATHS.record}
                params={{ resource: shownResource.def.name, id: String(shown.id) }}
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                <HugeiconsIcon icon={ArrowUpRight01Icon} strokeWidth={1.5} />
                {t(($) => $.views.open, {
                  title:
                    label.resourceOneInline(shownResource.def) ??
                    label.resourceInline(shownResource.def),
                })}
              </Link>
            ) : null}
          </header>
          {preview({ resource: shownResource, id: String(shown.id) })}
        </aside>
      )}
    </>
  );
}

export function Reading({
  view,
  plan,
  row,
  edit,
  marks,
  replyKey,
}: {
  readonly view: ViewContext;
  readonly plan: EventPlan;
  readonly row: Row;
  readonly edit: QuickEdit;
  readonly marks: ReadMarks;
  readonly replyKey: number;
}): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const face = useRecordFace();
  const admin = useAdmin();
  const { def } = view;
  const id = view.idOf(row);
  const title = face(def, row).title ?? label.resourceOne(def) ?? label.resource(def);
  const names = admin.resources.map((resource) => resource.def.name);
  const threaded =
    plan.person !== undefined && parentKey(plan, row) !== undefined && plan.body !== undefined;
  const target = eventTarget(def, plan, row, names);
  const embedded =
    plan.parent !== undefined &&
    target !== undefined &&
    target.resource === relationResource(plan.parent) &&
    target.id === parentKey(plan, row);
  const shown = new Set(
    [
      plan.person,
      plan.body,
      plan.time,
      plan.event,
      threaded || embedded ? plan.parent : undefined,
    ].flatMap((field) => (field === undefined ? [] : [field.name])),
  );
  const rest = recordFields(def).filter(
    (field) =>
      !shown.has(field.name) &&
      field.name !== def.idField &&
      !field.name.startsWith("_") &&
      !(
        field.type === "json" &&
        isRecord(row[field.name]) &&
        payloadDetails(def, plan, row, names, field).length === 0
      ),
  );
  const body = plan.body === undefined ? undefined : row[plan.body.name];
  const unread = marks.unread(id, row);
  return (
    <article
      data-slot="feed-reading"
      aria-label={title}
      className="flex min-h-0 min-w-0 flex-1 flex-col transition-opacity duration-base starting:opacity-0"
    >
      <header className="@container/reading flex min-w-0 items-center gap-2 border-b border-border px-(--gutter) py-2.5">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          {plan.person === undefined ? (
            <Heading view={view} plan={plan} row={row} />
          ) : (
            <Related view={view} field={plan.person} row={row} size={32} />
          )}
          {plan.time === undefined ? null : (
            <span
              data-slot="feed-time"
              className={cn(
                "min-w-0 truncate text-xs text-text-tertiary",
                plan.person !== undefined && "ps-10",
              )}
            >
              <Cell def={def} field={plan.time} record={row} />
            </span>
          )}
        </span>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                aria-keyshortcuts="U"
                onClick={() => marks.mark(id, unread)}
                className="shrink-0"
              />
            }
          >
            <HugeiconsIcon icon={unread ? MailOpen01Icon : Mail01Icon} strokeWidth={1.5} />
            <span className="@max-[34rem]/reading:sr-only">
              {unread ? t(($) => $.views.feed.read) : t(($) => $.views.feed.unread)}
            </span>
          </TooltipTrigger>
          <TooltipContent>
            {unread ? t(($) => $.views.feed.read) : t(($) => $.views.feed.unread)}
            <Kbd>U</Kbd>
          </TooltipContent>
        </Tooltip>
        {def.operations.get ? (
          <Button
            variant="ghost"
            size="sm"
            aria-keyshortcuts="Enter"
            onClick={() => view.open(id)}
            className="shrink-0"
          >
            <HugeiconsIcon icon={ArrowUpRight01Icon} strokeWidth={1.5} />
            <span className="@max-[34rem]/reading:sr-only">
              {t(($) => $.views.open, {
                title: label.resourceOneInline(def) ?? label.resourceInline(def),
              })}
            </span>
          </Button>
        ) : null}
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-(--gutter) [scrollbar-width:thin]">
        {plan.event === undefined || plan.person === undefined ? null : (
          <div className="text-base [&_[data-slot=feed-event]]:text-base">
            <EventLine view={view} row={row} />
          </div>
        )}
        {threaded ? (
          <Thread view={view} plan={plan} row={row} />
        ) : typeof body === "string" ? (
          <p className="max-w-prose text-sm/6 whitespace-pre-wrap text-text">{body}</p>
        ) : null}
        {rest.length === 0 ? null : (
          <dl className="grid max-w-xl grid-cols-[minmax(6rem,auto)_minmax(0,1fr)] items-center gap-x-4 gap-y-1.5 text-sm">
            {rest.map((field) => (
              <div key={field.name} className="contents">
                <dt className="text-text-secondary">{label.field(def, field)}</dt>
                <dd className="flex min-h-7 min-w-0 items-center">
                  <FieldValue view={view} plan={plan} field={field} row={row} edit={edit} />
                </dd>
              </div>
            ))}
          </dl>
        )}
        <EventContext view={view} plan={plan} row={row} />
      </div>
      <Reply view={view} plan={plan} row={row} focusKey={replyKey} />
    </article>
  );
}
