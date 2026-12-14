import { isEmptyValue, isRecord } from "@admigo/core/primitives";
import type { FieldDef, Id } from "@admigo/core";
import { Call02Icon, Mail01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { IconSvgElement } from "@hugeicons/react";
import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Cell,
  cellKind,
  FieldChip,
  RecordLine,
  RecordMark,
  relationResource,
  useRecordFace,
} from "@/entities/resource";
import { useSettings } from "@/shared/config";
import type { CellKind } from "@/entities/resource";
import { useLabel } from "@/shared/i18n";
import {
  buttonVariants,
  Skeleton,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/shadcn";
import { cardFacts, informativeFacts } from "../model/facts";
import { useQuickEdit } from "../model/use-quick-edit";
import type { QuickEdit } from "../model/use-quick-edit";
import { pickFields, useViewContext, useViewRows } from "../model/use-view";
import type { RecordSlot, ResourceViewProps, Row, ViewContext } from "../model/use-view";
import { QuickField } from "./quick-field";
import { MoreRows, ViewFrame } from "./view-frame";
import { filledText } from "@/shared/lib";

export interface DirectoryViewProps extends ResourceViewProps {
  readonly fields?: readonly string[];
  readonly renderCard?: (card: RecordSlot) => ReactNode;
}

const FACTS = 2;
const CANDIDATES = 8;
const DATES: ReadonlySet<string> = new Set(["date", "datetime"]);
const NAMED: ReadonlySet<CellKind> = new Set([
  "date",
  "datetime",
  "number",
  "money",
  "text",
  "code",
  "id",
]);
const CREATED_FIELD = /^created(_?(at|on))?$/i;
const CREATED_LABEL = /^created( at| on)?$/i;

interface CardFact {
  readonly field: FieldDef;
  readonly label: string;
}
const SKELETON_CARDS = 9;
const GRID =
  "grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] content-start gap-3 p-(--gutter)";

function DirectorySkeleton(): ReactElement {
  return (
    <div className={GRID}>
      {Array.from({ length: SKELETON_CARDS }, (_, index) => (
        <div
          key={index}
          className="flex items-center gap-3 rounded-lg border border-border-subtle p-3"
        >
          <Skeleton className="size-10 rounded-full" />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}

function EmailText({ email }: { readonly email: string }): ReactElement {
  const at = email.indexOf("@");
  if (at === -1) return <>{email}</>;
  return (
    <>
      {email.slice(0, at + 1)}
      <wbr />
      {email.slice(at + 1)}
    </>
  );
}

function Contact({
  href,
  icon,
  label,
}: {
  readonly href: string;
  readonly icon: IconSvgElement;
  readonly label: string;
}): ReactElement {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <a
            href={href}
            aria-label={label}
            onClick={(event) => event.stopPropagation()}
            className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
          />
        }
      >
        <HugeiconsIcon icon={icon} strokeWidth={1.5} />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function Person({
  view,
  row,
  name,
}: {
  readonly view: ViewContext;
  readonly row: Row;
  readonly name: string;
}) {
  const face = useRecordFace();
  const { def, shape } = view;
  const person = shape.person;
  if (shape.title !== undefined || person === undefined) {
    return <RecordMark face={face(def, row)} size={40} />;
  }
  const target = relationResource(person);
  const resource = target === undefined ? undefined : view.find(target);
  const value = row[person.name];
  if (
    resource === undefined ||
    (!isRecord(value) && typeof value !== "string" && typeof value !== "number")
  ) {
    return <span className="sr-only">{name}</span>;
  }
  const id: Row | Id = isRecord(value) ? value : value;
  return <RecordLine resource={resource} value={id} size={40} />;
}

function PersonCard({
  view,
  row,
  facts,
  edit,
  active,
}: {
  readonly view: ViewContext;
  readonly row: Row;
  readonly facts: readonly CardFact[];
  readonly edit: QuickEdit;
  readonly active: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { statuses } = useSettings();
  const faceOf = useRecordFace();
  const { def, shape } = view;
  const face = faceOf(def, row);
  const name = face.title ?? t(($) => $.views.untitled);
  const email = shape.email === undefined ? undefined : filledText(row[shape.email.name]);
  const phone = shape.phone === undefined ? undefined : filledText(row[shape.phone.name]);
  const role = shape.role ?? shape.status;
  const own = shape.title !== undefined;
  const shown = facts.filter((fact) => !isEmptyValue(row[fact.field.name]));
  const dated = (fact: CardFact) => DATES.has(fact.field.type);
  return (
    <article
      data-slot="person-card"
      data-active={active ? "" : undefined}
      aria-busy={edit.busy(row)}
      className="group/card relative flex h-full min-w-0 flex-col gap-1.5 rounded-lg border border-border-subtle bg-background p-3 shadow-edge transition-[border-color] duration-fast hover:border-border data-active:border-border-strong"
    >
      <button
        type="button"
        aria-label={t(($) => $.views.open, { title: name })}
        onClick={() => view.open(view.idOf(row))}
        className="absolute inset-0 cursor-pointer rounded-lg outline-none focus-visible:focus-ring"
      />
      <div className="pointer-events-none relative flex min-w-0 items-center gap-3 [&_a]:pointer-events-auto [&_button]:pointer-events-auto">
        <span className="flex min-w-0 flex-1 items-center gap-3">
          {own ? (
            <>
              <Person view={view} row={row} name={name} />
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium text-text-strong">{name}</span>
                {email === undefined ? null : (
                  <span className="text-xs wrap-break-word text-text-secondary">
                    <EmailText email={email} />
                  </span>
                )}
              </span>
            </>
          ) : (
            <Person view={view} row={row} name={name} />
          )}
        </span>
        {role === undefined ? null : (
          <QuickField def={def} field={role} row={row} edit={edit} className="shrink-0">
            <Cell def={def} field={role} record={row} />
          </QuickField>
        )}
        {email === undefined && phone === undefined ? null : (
          <div className="-me-1 flex shrink-0 items-center">
            {email === undefined ? null : (
              <Contact
                href={`mailto:${email}`}
                icon={Mail01Icon}
                label={t(($) => $.views.directory.email, { name })}
              />
            )}
            {phone === undefined ? null : (
              <Contact
                href={`tel:${phone.replaceAll(/[^\d+]/g, "")}`}
                icon={Call02Icon}
                label={t(($) => $.views.directory.call, { name })}
              />
            )}
          </div>
        )}
      </div>
      {shown.length === 0 ? null : (
        <div
          data-slot="card-facts"
          className={cn(
            "pointer-events-none relative flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1",
            own ? "ps-13" : "ps-12",
          )}
        >
          {shown
            .filter((fact) => !dated(fact))
            .map((fact) =>
              NAMED.has(cellKind(def, fact.field, statuses)) ? (
                <span key={fact.field.name} className="flex h-6 min-w-0 items-center gap-1 text-sm">
                  <span className="shrink-0 text-text-tertiary">{fact.label}</span>
                  <span className="flex min-w-0 items-center truncate text-text">
                    <Cell def={def} field={fact.field} record={row} />
                  </span>
                </span>
              ) : (
                <FieldChip
                  key={fact.field.name}
                  def={def}
                  field={fact.field}
                  record={row}
                  label={fact.label}
                />
              ),
            )}
          {shown.some(dated) ? (
            <span data-slot="card-date" className="flex w-full min-w-0 flex-wrap gap-x-3">
              {shown.filter(dated).map((fact) => (
                <span key={fact.field.name} className="flex h-6 min-w-0 items-center gap-1 text-sm">
                  <span className="shrink-0 text-text-tertiary">{fact.label}</span>
                  <span className="flex min-w-0 items-center truncate text-text">
                    <Cell def={def} field={fact.field} record={row} />
                  </span>
                </span>
              ))}
            </span>
          ) : null}
        </div>
      )}
    </article>
  );
}

function DirectoryBody({
  view,
  activeId,
  props,
}: {
  readonly view: ViewContext;
  readonly activeId?: string;
  readonly props: DirectoryViewProps;
}) {
  const { t } = useTranslation();
  const label = useLabel();
  const rows = useViewRows(view.resource, view.query);
  const edit = useQuickEdit(view.resource);
  const { shape } = view;
  const fields = pickFields(view.def, props.fields, [
    ...informativeFacts(
      [
        shape.phone,
        ...cardFacts(view.def, shape, CANDIDATES, [
          shape.email,
          shape.phone,
          shape.person,
          shape.role,
          shape.time,
        ]),
      ].filter((field): field is FieldDef => field !== undefined),
      rows.rows,
      FACTS,
    ),
    ...(shape.time === undefined ? [] : [{ ...shape.time, type: "date" as const }]),
  ]);
  const one = label.resourceOne(view.def);
  const facts = fields.map((field): CardFact => {
    const name = label.field(view.def, field);
    const since = one !== undefined && CREATED_FIELD.test(field.name) && CREATED_LABEL.test(name);
    return { field, label: since ? t(($) => $.views.directory.since, { resource: one }) : name };
  });
  return (
    <ViewFrame
      view={view}
      rows={rows}
      label={t(($) => $.views.directory.label, { resource: label.resource(view.def) })}
      slot="directory-view"
      skeleton={<DirectorySkeleton />}
    >
      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">
        <div role="list" className={GRID}>
          {rows.rows.map((raw) => {
            const row = edit.shown(raw);
            const id = view.idOf(row);
            return (
              <div role="listitem" key={id} className="min-w-0">
                {props.renderCard === undefined ? (
                  <PersonCard
                    view={view}
                    row={row}
                    facts={facts}
                    edit={edit}
                    active={activeId === id}
                  />
                ) : (
                  props.renderCard({
                    record: row,
                    id,
                    open: () => view.open(id),
                    save: (values) => edit.patch(row, values),
                  })
                )}
              </div>
            );
          })}
        </div>
        <MoreRows rows={rows} />
      </div>
    </ViewFrame>
  );
}

export function DirectoryView(props: DirectoryViewProps): ReactElement | null {
  const view = useViewContext(props);
  if (view === undefined) return null;
  return (
    <DirectoryBody
      key={view.def.name}
      view={view}
      props={props}
      {...(props.activeId === undefined ? {} : { activeId: props.activeId })}
    />
  );
}
