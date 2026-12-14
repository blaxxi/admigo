import { isEmptyValue } from "@admigo/core/primitives";
import { evaluateRule } from "@admigo/core";
import type { AdminResource, FieldDef, ResourceDef } from "@admigo/core";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { createContext, use, useId, useLayoutEffect, useRef } from "react";
import type { ReactElement, ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";
import {
  AncestorPath,
  Cell,
  LocaleChips,
  RecordMark,
  isOpaqueId,
  readableId,
  shortId,
  recordId,
  moneyOf,
  titleField,
  useAncestors,
  useContentLocale,
  useRecordFace,
  useRecordHeading,
  PendingName,
  TimelineBar,
  useTimelineChoice,
  pathOwner,
  prefixed,
  useRelatedRecord,
} from "@/entities/resource";
import { LinkedRecords } from "@/features/link-records";
import { useAdmin } from "@/shared/api";
import { recordSettings, ROUTE_PATHS, statusStyle, useSettings } from "@/shared/config";
import { useFormat, useLabel } from "@/shared/i18n";
import type { LabelSurface } from "@/shared/i18n";
import { PANEL_TONES, Status } from "@/shared/ui/blocks";
import type { PanelTone } from "@/shared/ui/blocks";
import { Amount, CountBadge, StatusText } from "@/shared/ui/data";
import { CopyButton } from "@/shared/ui/identity";
import { nestedField, withPaths } from "../model/nested";
import { relatedTarget } from "../model/related-target";
import type { RelatedTarget } from "../model/related-target";
import { useLinkedPaths, useRuleRecord } from "../model/use-linked-paths";
import type { RecordLayout } from "../model/layout";

const SURFACE: LabelSurface = "record";
const DIGIT = /\d/u;

type Row = Readonly<Record<string, unknown>>;

export type RecordVariant = "page" | "peek" | "embedded";

export function HeaderLine({
  def,
  record: own,
}: {
  readonly def: ResourceDef;
  readonly record: Row;
}): ReactElement | null {
  const { records, statuses } = useSettings();
  const admin = useAdmin();
  const label = useLabel();
  const find = (name: string) => admin.findResource(name)?.def;
  const wanted = (recordSettings(records, def.name).header ?? []).map((item) =>
    typeof item === "string" ? { field: item } : item,
  );
  const linked = useLinkedPaths(
    def,
    own,
    wanted.map((item) => item.field),
  );
  const ruled = useRuleRecord(
    def,
    own,
    wanted.flatMap((item) => (item.when === undefined ? [] : [item.when])),
  );
  const fields = wanted.flatMap((item) => nestedField(def, item.field, find) ?? []);
  const record = { ...withPaths(own, fields), ...linked };
  const items = wanted.flatMap(({ field: name, when, ...shown }) => {
    const field = fields.find((candidate) => candidate.name === name);
    if (field === undefined || isEmptyValue(record[name])) return [];
    return when === undefined || evaluateRule(when, { ...ruled, ...record })
      ? [{ field, ...shown }]
      : [];
  });
  if (items.length === 0) return null;
  const styleOf = (field: FieldDef, value: string | number) => {
    const owner = pathOwner(def, field.name, find);
    return (
      statusStyle(statuses, def.name, field.name, value) ??
      statusStyle(statuses, owner.def.name, owner.name, value)
    );
  };
  return (
    <ul
      data-slot="record-header-line"
      className="flex min-w-0 basis-full flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-secondary"
    >
      {items.map(({ field, prefix, as, tone }) => {
        const value = record[field.name];
        const text =
          typeof value !== "string" && typeof value !== "number"
            ? undefined
            : field.type === "enum"
              ? label.enumValue(def, field, value)
              : String(value);
        const style =
          typeof value === "string" || typeof value === "number"
            ? styleOf(field, value)
            : undefined;
        return (
          <li
            key={field.name}
            className="flex min-w-0 items-center gap-1"
            title={label.field(def, field, SURFACE)}
          >
            {prefix === undefined ? null : <span className="shrink-0">{prefix}</span>}
            {as === "badge" && text !== undefined ? (
              <Status label={text} {...(tone === undefined ? {} : { tone })} />
            ) : style === undefined || (typeof value !== "string" && typeof value !== "number") ? (
              <FactValue def={def} field={field} record={record} />
            ) : (
              <StatusText
                kind={style.glyph}
                hue={style.hue}
                label={label.enumValue(def, field, value)}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

function TitleLocales({
  def,
  record,
}: {
  readonly def: ResourceDef;
  readonly record: Row;
}): ReactElement | null {
  const { locale, locales, setLocale } = useContentLocale();
  const title = titleField(def);
  if (title?.type !== "translatable" || locales.length < 2) return null;
  return (
    <LocaleChips
      field={title}
      value={record[title.name]}
      active={locale}
      onPick={setLocale}
      className="shrink-0 flex-nowrap"
    />
  );
}

export function TitleLine({
  resource,
  layout,
  record,
  variant,
  heading,
}: {
  readonly resource: AdminResource;
  readonly layout: RecordLayout;
  readonly record: Row;
  readonly variant: RecordVariant;
  readonly heading: string;
}): ReactElement {
  const { def } = resource;
  const face = useRecordFace();
  const naming = useRecordHeading(def, record).pending;
  const named = naming ? <PendingName /> : heading;
  const ancestors = useAncestors(resource, recordId(def, record));
  const lead = layout.lead;
  const format = useFormat();
  const money = lead.kind === "money" ? moneyOf(lead.field, record, format.currency) : undefined;
  const size = variant === "page" ? "text-xl" : variant === "peek" ? "text-lg" : "text-base";
  const Heading = variant === "embedded" ? "h3" : "h1";
  return (
    <div
      data-slot="title-line"
      className={cn(
        "flex min-w-0 items-center gap-2",
        variant === "embedded" ? "min-h-5" : "min-h-7",
        variant === "page" && "grow basis-80 flex-wrap",
      )}
    >
      {money !== undefined ? (
        <Heading
          data-slot="record-title"
          data-baseline-group
          aria-busy={naming || undefined}
          className={cn("flex items-baseline gap-2 font-semibold text-text-strong trim-cap", size)}
        >
          {variant === "embedded" ? null : (
            <data
              value={String(recordId(def, record) ?? heading)}
              data-slot="record-name"
              className={cn(
                "text-sm font-medium text-text-secondary",
                variant === "page" && "sm:sr-only",
              )}
            >
              {named}
            </data>
          )}
          <Amount
            value={money.amount}
            code={money.currency}
            digits={money.summary}
            {...(money.summary < money.exact
              ? { title: format.moneyIn(money.amount, money.currency, money.exact, money.sign) }
              : {})}
            {...(money.sign === undefined ? {} : { sign: money.sign })}
            dimCents
            currency
          />
        </Heading>
      ) : (
        <>
          <AncestorPath
            names={ancestors.map((node) => node.label)}
            tight={variant !== "page"}
            size="sm"
          />
          <RecordMark face={face(def, record)} size={24} heading />
          <Heading
            data-slot="record-title"
            aria-busy={naming || undefined}
            className={cn(
              "min-w-0 font-semibold text-text-strong",
              variant === "page" ? "grow basis-64 wrap-break-word trim-cap" : "truncate-cap",
              size,
            )}
          >
            {named}
          </Heading>
          <TitleLocales def={def} record={record} />
        </>
      )}
      {variant === "embedded" ? null : <HeaderLine def={def} record={record} />}
    </div>
  );
}

export function FactValue({
  def,
  field,
  record,
}: {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly record: Row;
}): ReactElement {
  const { t } = useTranslation();
  const value = record[field.name];
  if (field.name === def.idField && (typeof value === "string" || typeof value === "number")) {
    const spelled =
      typeof value === "string" &&
      (!DIGIT.test(value) || (!readableId(value) && !isOpaqueId(value)));
    const text = spelled
      ? value
      : field.prefix === undefined
        ? t(($) => $.shell.recordTitle, { id: shortId(value) })
        : prefixed(field, shortId(value));
    return (
      <span className="flex min-w-0 items-center gap-1 text-sm font-medium text-text-strong tabular-nums">
        <span
          className={cn("min-w-0 truncate", spelled && "font-mono text-xs font-normal")}
          title={String(value)}
        >
          {text}
        </span>
        <CopyButton
          value={String(value)}
          label={t(($) => $.record.copyId, { value: text })}
          copiedLabel={t(($) => $.cells.copied)}
        />
      </span>
    );
  }
  const cell = <Cell def={def} field={field} record={record} />;
  return field.link === undefined ? (
    <RecordLink def={def} field={field} record={record}>
      {cell}
    </RecordLink>
  ) : (
    cell
  );
}

function RecordLink({
  def,
  field,
  record,
  children,
}: {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly record: Row;
  readonly children: ReactElement;
}): ReactElement {
  const admin = useAdmin();
  const found = relatedTarget(admin, def, field, record);
  if (found === undefined || !found.target.def.operations.get) return children;
  return <TargetLink found={found}>{children}</TargetLink>;
}

function TargetLink({
  found,
  children,
}: {
  readonly found: RelatedTarget;
  readonly children: ReactElement;
}): ReactElement {
  const { target, value, keyedBy } = found;
  const { record } = useRelatedRecord(target, value, keyedBy !== undefined, keyedBy);
  const raw = keyedBy === undefined ? found.id : recordId(target.def, record ?? {});
  if (typeof raw !== "string" && typeof raw !== "number") return children;
  return (
    <Link
      to={ROUTE_PATHS.record}
      params={{ resource: target.def.name, id: String(raw) }}
      className="flex min-w-0 rounded-sm outline-none focus-visible:focus-ring"
    >
      {children}
    </Link>
  );
}

function useRowStarts<T extends HTMLElement>(): RefObject<T | null> {
  const list = useRef<T>(null);
  useLayoutEffect(() => {
    const node = list.current;
    if (node === null) return undefined;
    const mark = () => {
      let top: number | undefined;
      for (const item of node.children) {
        const offset = item instanceof HTMLElement ? item.offsetTop : undefined;
        item.toggleAttribute("data-row-start", offset !== top);
        top = offset;
      }
    };
    mark();
    const observer = new ResizeObserver(mark);
    observer.observe(node);
    return () => observer.disconnect();
  });
  return list;
}

export interface FactGroup {
  readonly label: string;
  readonly rest: readonly FieldDef[];
}

const NO_GROUPS: ReadonlyMap<string, FactGroup> = new Map();

export function Facts({
  def,
  layout,
  record: own,
  timeline: timed = true,
  joined = NO_GROUPS,
  labels = true,
}: {
  readonly def: ResourceDef;
  readonly layout: RecordLayout;
  readonly record: Row;
  readonly timeline?: boolean;
  readonly joined?: ReadonlyMap<string, FactGroup>;
  readonly labels?: boolean;
}): ReactElement | null {
  const every = [...layout.facts, ...[...joined.values()].flatMap((group) => group.rest)];
  const linked = useLinkedPaths(
    def,
    own,
    every.map((field) => field.name),
  );
  const record = { ...withPaths(own, every), ...linked };
  const label = useLabel();
  const admin = useAdmin();
  const { records } = useSettings();
  const list = useRowStarts<HTMLDListElement>();
  const timeline = useTimelineChoice(def);
  const resource = admin.resources.find((candidate) => candidate.def === def);
  const id = record[def.idField];
  const owner =
    resource !== undefined && (typeof id === "string" || typeof id === "number")
      ? { resource, id }
      : undefined;
  const shows = (field: FieldDef) => {
    const value = record[field.name];
    return field.emptyText !== undefined || (value !== undefined && value !== null && value !== "");
  };
  const partsOf = (field: FieldDef) =>
    [field, ...(joined.get(field.name)?.rest ?? [])].filter(shows);
  const facts = [...(layout.status === undefined ? [] : [layout.status]), ...layout.facts].filter(
    (field) => partsOf(field).length > 0,
  );
  const chosen = recordSettings(records, def.name).facts;
  const links =
    owner === undefined
      ? []
      : layout.links.filter((field) => chosen === undefined || chosen.includes(field.name));
  const bar =
    timeline === undefined || !timed ? null : (
      <TimelineBar def={def} record={record} choice={timeline} />
    );
  if (facts.length === 0 && links.length === 0) return bar;
  const column =
    "flex min-w-0 flex-col gap-1 min-[900px]:border-s min-[900px]:border-border min-[900px]:px-3 min-[900px]:data-row-start:border-s-transparent";
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {bar}
      <dl
        ref={list}
        data-slot="facts"
        className="grid grid-cols-2 gap-x-6 gap-y-3 min-[900px]:-ms-[13px] min-[900px]:flex min-[900px]:flex-wrap min-[900px]:gap-x-0"
      >
        {facts.map((field) => {
          const group = joined.get(field.name);
          return (
            <div key={field.name} className={cn(column, "min-[900px]:max-w-72")}>
              <dt className={labels ? "text-xs text-text-secondary" : "sr-only"}>
                {group?.label ?? label.field(def, field, SURFACE)}
              </dt>
              <dd className="flex min-h-5 min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                {group === undefined ? (
                  <FactValue def={def} field={field} record={record} />
                ) : (
                  partsOf(field).map((part) => (
                    <span
                      key={part.name}
                      data-slot="fact-part"
                      className="flex min-w-0 items-center"
                      title={label.field(def, part, SURFACE)}
                    >
                      <FactValue def={def} field={part} record={record} />
                    </span>
                  ))
                )}
              </dd>
            </div>
          );
        })}
        {owner === undefined
          ? null
          : links.map((field) => (
              <div key={field.name} className={cn(column, "col-span-2 min-[900px]:max-w-120")}>
                <dt className="text-xs text-text-secondary">{label.field(def, field, SURFACE)}</dt>
                <dd className="-my-1 flex min-h-7 min-w-0 items-center">
                  <LinkedRecords
                    resource={owner.resource}
                    recordId={owner.id}
                    field={field}
                    value={record[field.name]}
                  />
                </dd>
              </div>
            ))}
      </dl>
    </div>
  );
}

const SectionSummary = createContext<string | undefined>(undefined);

export const SectionSummaryProvider = SectionSummary;

export function Section({
  title,
  description: described,
  tone,
  icon,
  count,
  action,
  children,
  className,
}: {
  readonly title: string;
  readonly description?: string;
  readonly tone?: PanelTone | undefined;
  readonly icon?: ReactNode;
  readonly count?: number;
  readonly action?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
}): ReactElement {
  const heading = useId();
  const note = useId();
  const summary = use(SectionSummary);
  const description = described ?? summary;
  return (
    <section
      aria-labelledby={heading}
      {...(description === undefined ? {} : { "aria-describedby": note })}
      data-tone={tone}
      className={cn(
        "flex min-w-0 flex-col gap-2",
        tone === undefined ? undefined : PANEL_TONES[tone].frame,
        className,
      )}
    >
      <header className="flex min-h-7 flex-col justify-center gap-0.5">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {icon === undefined ? null : (
            <span
              aria-hidden
              className={cn(
                "flex size-4 shrink-0 items-center justify-center [&_svg]:size-4",
                tone === undefined ? "text-text-secondary" : PANEL_TONES[tone].icon,
              )}
            >
              {icon}
            </span>
          )}
          <h2 id={heading} className="text-sm font-semibold text-text-strong">
            {title}
          </h2>
          {count === undefined ? null : <CountBadge value={count} />}
          {action === undefined ? null : <span className="ms-auto">{action}</span>}
        </span>
        {description === undefined ? null : (
          <p id={note} className="text-sm text-text-secondary text-pretty">
            {description}
          </p>
        )}
      </header>
      {children}
    </section>
  );
}
