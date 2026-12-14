import { isEmptyValue, isRecord } from "@admigo/core/primitives";
import { evaluateRule } from "@admigo/core";
import type { FieldDef, ResourceDef } from "@admigo/core";
import { cn } from "cn";
import { get } from "es-toolkit/compat";
import { Fragment, useMemo, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { statusStyle, useSettings } from "@/shared/config";
import type { StatusStyle, StatusStyles, ThreadBadge, ThreadSettings } from "@/shared/config";
import { useFormat, useLabel } from "@/shared/i18n";
import type { Labels } from "@/shared/i18n";
import { Separated } from "@/shared/ui/blocks";
import { StatusText } from "@/shared/ui/data";
import { Lightbox } from "@/shared/ui/media";
import { Markdown } from "@/shared/ui/rich";
import { Badge } from "@/shared/ui/shadcn";
import { useTemplate } from "../model/use-template";
import type { TemplateFill } from "../model/use-template";
import { galleryImages } from "../model/gallery";
import { useLinkTarget } from "../model/link-target";
import { isQuietSpeaker, messagePlan, partAt, speakerAlign, threadPlan } from "../model/thread";
import { useAdmin } from "@/shared/api";
import type { SpeakerAlign, ThreadPlan } from "../model/thread";
import type { LinkTarget } from "../model/link-target";
import { Cell } from "./cells/cell";
import { GalleryThumb } from "./cells/gallery-cell";
import { LinkAnchor } from "./link-anchor";
import { ObjectList } from "./object-list";

type Row = Readonly<Record<string, unknown>>;

export type ThreadSide = "start" | "end";

const PATH_SEPARATOR = ".";

const LINK =
  "rounded-xs font-medium text-text-strong underline decoration-border-strong underline-offset-3 outline-none transition-colors duration-instant hover:decoration-text-strong focus-visible:focus-ring";

export function ThreadEntry({
  speaker,
  time,
  body,
  extra,
  side,
  badges,
  footer,
  quiet = false,
}: {
  readonly speaker: ReactNode;
  readonly time?: ReactNode;
  readonly body: ReactNode;
  readonly extra?: ReactNode;
  readonly side?: ThreadSide;
  readonly badges?: ReactNode;
  readonly footer?: ReactNode;
  readonly quiet?: boolean;
}): ReactElement {
  const content =
    body === "" ? null : typeof body === "string" ? (
      <p
        data-slot="thread-body"
        className={cn(
          "text-sm whitespace-pre-line wrap-break-word text-pretty",
          quiet ? "text-text-secondary" : "text-text",
        )}
      >
        {body}
      </p>
    ) : (
      <div data-slot="thread-body" className="min-w-0 text-sm text-text">
        {body}
      </div>
    );
  const heading = (
    <div
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs",
        side === "end" && "justify-end",
      )}
    >
      <span data-slot="thread-speaker" className="min-w-0 truncate font-medium text-text-strong">
        {speaker}
      </span>
      {badges}
      {time === undefined ? null : (
        <span className="shrink-0 text-text-secondary tabular-nums">{time}</span>
      )}
    </div>
  );
  if (side === undefined)
    return (
      <li data-slot="thread-entry" className="flex min-w-0 flex-col gap-1">
        {heading}
        {content}
        {extra}
        {footer}
      </li>
    );
  return (
    <li
      data-slot="thread-entry"
      data-side={side}
      data-quiet={quiet ? "" : undefined}
      className={cn("flex min-w-0 flex-col gap-1", side === "end" ? "items-end" : "items-start")}
    >
      <div className="max-w-[min(100%,42rem)] px-1">{heading}</div>
      {content === null && extra === undefined ? null : (
        <div
          data-slot="thread-bubble"
          className={cn(
            "flex max-w-[min(100%,42rem)] min-w-0 flex-col gap-2 rounded-lg p-3",
            quiet
              ? "border border-dashed border-border bg-transparent"
              : side === "end"
                ? "rounded-se-sm bg-fill"
                : "rounded-ss-sm border border-border bg-card text-card-foreground",
          )}
        >
          {content}
          {extra}
        </div>
      )}
      {footer === undefined ? null : <div className="max-w-[min(100%,42rem)] px-1">{footer}</div>}
    </li>
  );
}

function ordered(plan: ThreadPlan, rows: readonly Row[]): readonly Row[] {
  const order = plan.order ?? plan.time;
  if (order === undefined) return rows;
  const key = (row: Row) => {
    const value = row[order.name];
    if (typeof value === "number") return value;
    return typeof value === "string" ? Date.parse(value) : Number.POSITIVE_INFINITY;
  };
  return [...rows].sort((left, right) => key(left) - key(right));
}

function speakerText(
  def: ResourceDef,
  field: FieldDef | undefined,
  row: Row,
  label: ReturnType<typeof useLabel>,
): string {
  if (field === undefined) return "";
  const value = row[field.name];
  if (typeof value === "string" || typeof value === "number")
    return field.type === "enum" ? label.enumValue(def, field, value) : String(value);
  if (isRecord(value)) {
    const name = value["name"] ?? value["title"] ?? value["email"];
    return typeof name === "string" ? name : "";
  }
  return "";
}

function ownerOf(row: Row, path: string): Row | undefined {
  const parent = path.split(PATH_SEPARATOR).slice(0, -1).join(PATH_SEPARATOR);
  const owner: unknown = parent === "" ? row : get(row, parent);
  return isRecord(owner) ? owner : undefined;
}

interface ThreadScope {
  readonly def: ResourceDef;
  readonly items: ResourceDef;
  readonly plan: ThreadPlan;
  readonly prefix: string | undefined;
}

const TEMPLATE = "{";

function PathValue({
  scope,
  row,
  path,
}: {
  readonly scope: ThreadScope;
  readonly row: Row;
  readonly path: string;
}): ReactElement | null {
  const field = partAt(scope.plan.parts, path);
  const owner = ownerOf(row, path);
  if (field === undefined || owner === undefined || isEmptyValue(owner[field.name])) return null;
  const name = scope.prefix === undefined ? path : `${scope.prefix}${PATH_SEPARATOR}${path}`;
  return (
    <Cell def={scope.def} field={{ ...field, name }} record={owner} value={owner[field.name]} />
  );
}

function MetaValue({
  scope,
  row,
  entry,
}: {
  readonly scope: ThreadScope;
  readonly row: Row;
  readonly entry: string;
}): ReactNode {
  const fill = useTemplate();
  if (!entry.includes(TEMPLATE)) return <PathValue scope={scope} row={row} path={entry} />;
  return fill(entry, row, { def: scope.items }) ?? null;
}

function shownMeta(entry: string, row: Row, fill: TemplateFill, scope: ThreadScope): boolean {
  if (!entry.includes(TEMPLATE)) return !isEmptyValue(get(row, entry));
  return fill(entry, row, { def: scope.items }) !== undefined;
}

function holds(rule: ThreadBadge["when"], row: Row): boolean {
  return rule === undefined || evaluateRule(rule, { ...row });
}

function statusBadge(
  scope: ThreadScope,
  row: Row,
  path: string,
  statuses: StatusStyles,
  label: Labels,
): (StatusStyle & { readonly text: string }) | undefined {
  const field = partAt(scope.plan.parts, path);
  const value: unknown = get(row, path);
  if (field === undefined || (typeof value !== "string" && typeof value !== "number"))
    return undefined;
  const name = scope.prefix === undefined ? path : `${scope.prefix}${PATH_SEPARATOR}${path}`;
  const style = statusStyle(statuses, scope.def.name, name, value);
  return style === undefined
    ? undefined
    : { ...style, text: label.enumValue(scope.def, field, value) };
}

const OWN_CHIP =
  "has-data-[slot=chip]:h-auto has-data-[slot=chip]:overflow-visible has-data-[slot=chip]:border-0 has-data-[slot=chip]:p-0 has-data-[slot=tag]:h-auto has-data-[slot=tag]:overflow-visible has-data-[slot=tag]:border-0 has-data-[slot=tag]:p-0";

function Badges({
  scope,
  row,
  badges,
}: {
  readonly scope: ThreadScope;
  readonly row: Row;
  readonly badges: readonly ThreadBadge[];
}): ReactNode {
  const fill = useTemplate();
  const { statuses } = useSettings();
  const label = useLabel();
  return badges.flatMap((badge, index) => {
    if (!holds(badge.when, row)) return [];
    if (badge.field === undefined) {
      const text = fill(badge.label, row, { def: scope.items });
      return text === undefined
        ? []
        : [
            <Badge key={index} data-slot="thread-badge" variant="secondary">
              {text}
            </Badge>,
          ];
    }
    if (isEmptyValue(get(row, badge.field))) return [];
    const toned = statusBadge(scope, row, badge.field, statuses, label);
    if (toned !== undefined)
      return [
        <span key={index} data-slot="thread-badge" className="inline-flex">
          <StatusText variant="tag" kind={toned.glyph} hue={toned.hue} label={toned.text} />
        </span>,
      ];
    return [
      <Badge key={index} data-slot="thread-badge" variant="outline" className={OWN_CHIP}>
        <PathValue scope={scope} row={row} path={badge.field} />
      </Badge>,
    ];
  });
}

function Footer({
  scope,
  row,
  meta,
  link,
}: {
  readonly scope: ThreadScope;
  readonly row: Row;
  readonly meta: readonly string[];
  readonly link: { readonly target: LinkTarget; readonly label: string } | undefined;
}): ReactElement {
  return (
    <p
      data-slot="thread-meta"
      className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-text-secondary tabular-nums"
    >
      <Separated>
        {meta.map((entry) => (
          <MetaValue key={entry} scope={scope} row={row} entry={entry} />
        ))}
        {link === undefined ? null : (
          <LinkAnchor target={link.target} slot="thread-link" className={LINK}>
            {link.label}
          </LinkAnchor>
        )}
      </Separated>
    </p>
  );
}

function Attachments({
  field,
  value,
}: {
  readonly field: FieldDef;
  readonly value: unknown;
}): ReactElement | null {
  const { t } = useTranslation();
  const [open, setOpen] = useState<number | undefined>(undefined);
  const images = galleryImages(field, value);
  if (images.length === 0) return null;
  return (
    <div data-slot="thread-attachments" className="flex flex-wrap gap-2">
      {images.map((image, index) => (
        <GalleryThumb
          key={image.key}
          image={image}
          label={t(($) => $.gallery.open, { index: index + 1, count: images.length })}
          onOpen={() => setOpen(index)}
          className="relative h-24 w-32 shrink-0 overflow-hidden rounded-md bg-fill-subtle after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:shadow-[inset_0_0_0_1px_var(--border)]"
        />
      ))}
      {open === undefined ? null : (
        <Lightbox
          images={images.map((image) => ({
            src: image.url,
            ...(image.width === undefined ? {} : { width: image.width }),
            ...(image.height === undefined ? {} : { height: image.height }),
          }))}
          index={open}
          onClose={() => setOpen(undefined)}
        />
      )}
    </div>
  );
}

function sideOf(align: ThreadSettings["align"] | SpeakerAlign, row: Row): ThreadSide | undefined {
  if (align === undefined) return undefined;
  const ends: readonly unknown[] = typeof align.end === "string" ? [align.end] : align.end;
  return ends.includes(get(row, align.by)) ? "end" : "start";
}

function bodyOf(field: FieldDef, row: Row): ReactNode {
  const text = String(row[field.name] ?? "");
  if (text === "" || field.format !== "markdown") return text;
  return <Markdown citations={field.markers === "citations"}>{text}</Markdown>;
}

function MessageItems({
  scope,
  row,
  name,
}: {
  readonly scope: ThreadScope;
  readonly row: Row;
  readonly name: string;
}): ReactElement | null {
  const { fields } = useSettings();
  const label = useLabel();
  const field = scope.plan.parts.find((part) => part.name === name);
  const value = row[name];
  if (field === undefined || !Array.isArray(value) || value.length === 0) return null;
  const path = scope.prefix === undefined ? name : `${scope.prefix}${PATH_SEPARATOR}${name}`;
  const shown = fields?.[scope.def.name]?.[path];
  const as = shown?.as;
  return (
    <ObjectList
      label={label.field(scope.items, field, "record")}
      items={value.filter(isRecord)}
      item={shown?.item ?? { title: "{title}" }}
      {...(field.items?.fields === undefined ? {} : { fields: field.items.fields })}
      as={as === "chips" || as === "cards" || as === "disclosure" ? as : "numbered"}
      {...(shown?.limit === undefined ? {} : { limit: shown.limit })}
    />
  );
}

const NO_SETTINGS: ThreadSettings = {};

export function ThreadMessages({
  def,
  plan,
  rows: given,
  settings = NO_SETTINGS,
  path,
  className,
}: {
  readonly def: ResourceDef;
  readonly plan: ThreadPlan;
  readonly rows: readonly Row[];
  readonly settings?: ThreadSettings;
  readonly path?: string;
  readonly className?: string | undefined;
}): ReactElement {
  const label = useLabel();
  const fill = useTemplate();
  const scope = useMemo(
    (): ThreadScope => ({ def, items: { ...def, fields: plan.parts }, plan, prefix: path }),
    [def, plan, path],
  );
  const format = useFormat();
  const resolve = useLinkTarget();
  const rows = ordered(plan, given);
  const dayOf = (row: Row) => {
    const at = plan.time === undefined ? undefined : row[plan.time.name];
    return typeof at === "string" && at !== "" ? format.fullDate(at) : undefined;
  };
  const days = new Set(rows.map(dayOf).filter((day) => day !== undefined));
  const grouped = days.size > 1;
  const align = settings.align ?? speakerAlign(plan);
  const aligned = align !== undefined;
  return (
    <ol
      data-slot="message-thread"
      className={cn("flex min-w-0 flex-col", aligned ? "gap-4" : "gap-3", className)}
    >
      {rows.map((row, index) => {
        const day = dayOf(row);
        const previous = index === 0 ? undefined : dayOf(rows[index - 1] ?? {});
        const at = plan.time === undefined ? undefined : row[plan.time.name];
        const photos = plan.attachments === undefined ? undefined : row[plan.attachments.name];
        const side = sideOf(align, row);
        const quiet = plan.speaker !== undefined && isQuietSpeaker(row[plan.speaker.name]);
        const time =
          typeof at === "string" && at !== "" ? (
            <time dateTime={at} title={format.fullDateTime(at)}>
              {grouped ? format.clock(new Date(at)) : format.listDateTime(at)}
            </time>
          ) : undefined;
        const meta = (settings.meta ?? []).filter((entry) => shownMeta(entry, row, fill, scope));
        const target = settings.link === undefined ? undefined : resolve(settings.link, row);
        const footer =
          meta.length === 0 && target === undefined ? undefined : (
            <Footer
              scope={scope}
              row={row}
              meta={meta}
              link={
                target === undefined || settings.link?.label === undefined
                  ? undefined
                  : { target, label: settings.link.label }
              }
            />
          );
        const listed = settings.items === undefined ? undefined : row[settings.items];
        const items =
          settings.items === undefined || !Array.isArray(listed) || listed.length === 0 ? null : (
            <MessageItems scope={scope} row={row} name={settings.items} />
          );
        const pictures =
          plan.attachments !== undefined && Array.isArray(photos) && photos.length > 0 ? (
            <Attachments field={plan.attachments} value={photos} />
          ) : null;
        const extra =
          items === null && pictures === null ? undefined : (
            <>
              {pictures}
              {items}
            </>
          );
        const badges =
          settings.badges === undefined ? undefined : (
            <Badges scope={scope} row={row} badges={settings.badges} />
          );
        return (
          <Fragment key={String(row["id"] ?? index)}>
            {grouped && day !== undefined && day !== previous ? (
              <li
                data-slot="thread-day"
                className={cn(
                  "pt-1 text-xs font-medium text-text-secondary first:pt-0",
                  aligned && "text-center",
                )}
              >
                {day}
              </li>
            ) : null}
            <ThreadEntry
              speaker={speakerText(def, plan.speaker, row, label)}
              {...(time === undefined ? {} : { time })}
              body={bodyOf(plan.body, row)}
              {...(side === undefined ? {} : { side })}
              {...(badges === undefined ? {} : { badges })}
              {...(footer === undefined ? {} : { footer })}
              {...(extra === undefined ? {} : { extra })}
              quiet={quiet}
            />
          </Fragment>
        );
      })}
    </ol>
  );
}

export function MessageThread({
  def,
  field,
  value,
}: {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly value: unknown;
}): ReactElement | null {
  const { threads } = useSettings();
  const plan = threadPlan(field);
  if (plan === undefined || !Array.isArray(value)) return null;
  const found = threads?.[`${def.name}${PATH_SEPARATOR}${field.name}`];
  const settings = found === false ? undefined : found;
  return (
    <ThreadMessages
      def={def}
      plan={plan}
      rows={value.filter(isRecord)}
      path={field.name}
      {...(settings === undefined ? {} : { settings })}
    />
  );
}

export interface ThreadProps {
  readonly rows: readonly Row[];
  readonly fields?: readonly FieldDef[];
  readonly resource?: string;
  readonly plan?: ThreadPlan;
  readonly align?: ThreadSettings["align"];
  readonly meta?: ThreadSettings["meta"];
  readonly badges?: ThreadSettings["badges"];
  readonly link?: ThreadSettings["link"];
  readonly className?: string;
}

const NO_PARTS: readonly FieldDef[] = [];
const NO_OPERATIONS = { list: false, get: false, create: false, update: false, delete: false };

export function Thread({
  rows,
  fields,
  resource,
  plan,
  align,
  meta,
  badges,
  link,
  className,
}: ThreadProps): ReactElement | null {
  const admin = useAdmin();
  const owner = resource === undefined ? undefined : admin.findResource(resource)?.def;
  const parts = fields ?? owner?.fields ?? NO_PARTS;
  const def = useMemo(
    (): ResourceDef =>
      owner ?? {
        name: "thread",
        label: "",
        path: "",
        idField: "id",
        fields: parts,
        operations: NO_OPERATIONS,
      },
    [owner, parts],
  );
  const found = plan ?? messagePlan(parts);
  if (found === undefined) return null;
  return (
    <ThreadMessages
      def={def}
      plan={found}
      rows={rows}
      className={className}
      settings={{
        ...(align === undefined ? {} : { align }),
        ...(meta === undefined ? {} : { meta }),
        ...(badges === undefined ? {} : { badges }),
        ...(link === undefined ? {} : { link }),
      }}
    />
  );
}
