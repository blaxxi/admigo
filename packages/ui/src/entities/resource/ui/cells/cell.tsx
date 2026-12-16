import { isEmptyValue, isRecord } from "@admigo/core/primitives";
import { fillTemplate } from "@admigo/core";
import type { AdminResource, FieldDef, ResourceDef, TemplatePart } from "@admigo/core";
import { cn } from "cn";
import { Hint } from "@/shared/ui/blocks";
import { Meter, Progress } from "@/shared/ui/data";
import type { MeterTone } from "@/shared/ui/data";
import { ArrowLeft02Icon, ArrowRight02Icon, ViewIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { get } from "es-toolkit/compat";
import { omit } from "es-toolkit/object";
import { use, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useRelatedRecord } from "../../model/use-relation";
import {
  codeText,
  enumText,
  moneyCellText,
  namedText,
  numberCellText,
} from "../../model/cell-text";
import { useSourceOptions } from "../../model/use-source-options";
import { useAdmin, useApiOrigin } from "@/shared/api";
import { imageShow, listText, replacedText, useMinute, webHref } from "@/shared/lib";
import { Badge, Button } from "@/shared/ui/shadcn";
import { kindText, statusStyle, useFieldKind, useKindFormat, useSettings } from "@/shared/config";
import { useFormat, useLabel } from "@/shared/i18n";
import { useSectionPreview } from "@/shared/ui/record-preview";
import { cellKind, shownKind } from "../../model/cell-kind";
import type { CellKind } from "../../model/cell-kind";
import { embeddedDef } from "../../model/embedded";
import { isoMoment, pictureAddress } from "../../model/field-roles";
import { fieldLink, useLinkTarget } from "../../model/link-target";
import type { LinkTarget } from "../../model/link-target";
import { LinkAnchor } from "../link-anchor";
import { Stacked } from "./stacked";
import {
  onSurface,
  prefixed,
  secondaryItems,
  secondaryTemplates,
  secondaryTone,
  toneOf,
} from "../../model/field-rules";
import { useCellSurface } from "../../model/cell-surface";
import { useTimedTemplates } from "../../model/use-template";
import type { Tone } from "../../model/field-rules";
import { periodUnit } from "../../model/period";
import { isBlank, numberRuns } from "../../model/ranges";
import {
  isOwnEmail,
  plainText,
  relationKey,
  relationResource,
  standInCover,
} from "../../model/presentation";
import { isEvent } from "../../model/record-name";
import { joinedText } from "../../model/structure";
import { isOnePerParent } from "../../model/singleton";
import { valueHueKey } from "../../model/value-hue";
import { useSiteDomain } from "../../model/use-site";
import { DateCell, PeriodCell } from "./date-cell";
import { FieldPeek } from "./field-peek";
import { EmbeddedChip } from "./embedded-record";
import { EventCell } from "./event-cell";
import { KeyedRelation, PrimaryCell, RelationCell } from "./record-cells";
import type { TreeSlot } from "./record-cells";
import { ChipsCell } from "./chips-cell";
import { GalleryCell, ImageCell } from "./gallery-cell";
import { KindCell } from "./kind-cell";
import { ListCell, ObjectCell } from "./list-cell";
import { LocaleCell, TranslationCell } from "./translation-cell";
import { UnionCell } from "./union-cell";
import { useFieldDisplay } from "../../model/use-field-display";
import {
  BooleanCell,
  CodeCell,
  DetailValue,
  EmailCell,
  EmptyCell,
  LinkCell,
  NumberCell,
  Sited,
  PhoneCell,
  StatusCell,
  TagCell,
  TextCell,
} from "./values";

type Row = Readonly<Record<string, unknown>>;

export interface CellProps {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly record: Row;
  readonly value?: unknown;
  readonly tree?: TreeSlot;
  readonly locale?: string;
  readonly term?: string;
  readonly digits?: number;
}

function Enum({
  def,
  field,
  value,
  status,
  plain,
  lead,
}: CellProps & {
  readonly status: boolean;
  readonly plain: boolean;
  readonly lead?: ReactNode;
}) {
  const { full, short } = enumText(def, field, value, useLabel());
  const shown = (
    <EnumFace
      def={def}
      field={field}
      value={value}
      text={short ?? full}
      status={status}
      plain={plain}
      lead={lead}
    />
  );
  return short === undefined || short === full ? shown : <Hint content={full}>{shown}</Hint>;
}

function EnumFace({
  def,
  field,
  value,
  text,
  status,
  plain,
  lead,
}: {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly value: unknown;
  readonly text: string;
  readonly status: boolean;
  readonly plain: boolean;
  readonly lead: ReactNode;
}): ReactElement {
  const { statuses } = useSettings();
  const site = useSiteDomain()(def, field, value);
  if (plain) return <TextCell className="text-text-secondary">{text}</TextCell>;
  const style = status ? statusStyle(statuses, def.name, field.name, value) : undefined;
  if (style !== undefined)
    return <StatusCell kind={style.glyph} hue={style.hue} label={text} lead={lead} />;
  const face =
    status && typeof value === "boolean" ? (
      <BooleanCell value={value} label={text} />
    ) : status && site === undefined ? (
      <TextCell>{text}</TextCell>
    ) : (
      <TagCell hueKey={valueHueKey(def.name, field.name, value)} label={text} site={site} />
    );
  if (lead === undefined) return face;
  return (
    <span data-slot="cell-led" className="flex min-w-0 items-baseline gap-1.5">
      {lead}
      <span className="min-w-0 truncate">{face}</span>
    </span>
  );
}

function ownedField(owner: ResourceDef, target: ResourceDef): FieldDef | undefined {
  if (!isOnePerParent(target)) return undefined;
  const key = target.fields.find((candidate) => candidate.name === target.idField);
  if (key === undefined || relationResource(key) !== owner.name) return undefined;
  return target.fields.find((candidate) => candidate.type === "enum");
}

function OwnedValue({
  target,
  field,
  id,
}: {
  readonly target: AdminResource;
  readonly field: FieldDef;
  readonly id: string | number;
}) {
  const { record } = useRelatedRecord(target, id);
  if (record === undefined || isEmptyValue(record[field.name])) return <EmptyCell />;
  return <Cell def={target.def} field={field} record={record} />;
}

export function Relation({
  def,
  field,
  value,
}: {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly value: unknown;
}) {
  const admin = useAdmin();
  const target = admin.findResource(relationResource(field));
  if (target === undefined) return <TextCell>{String(value)}</TextCell>;
  const key = relationKey(field, target.def);
  if (key !== undefined && (typeof value === "string" || typeof value === "number"))
    return <KeyedRelation resource={target} field={key} value={value} />;
  const owned = ownedField(def, target.def);
  if (owned !== undefined && (typeof value === "string" || typeof value === "number"))
    return <OwnedValue target={target} field={owned} id={value} />;
  if (isRecord(value) || typeof value === "string" || typeof value === "number") {
    return <RelationCell resource={target} value={value} />;
  }
  return <EmptyCell />;
}

export function Money({ field, record }: { readonly field: FieldDef; readonly record: Row }) {
  const format = useFormat();
  const detail = use(DetailValue);
  const surface = useCellSurface();
  const exact = moneyCellText(field, record, format, "exact");
  if (exact === undefined) return <EmptyCell />;
  if (detail) return <NumberCell strong>{exact}</NumberCell>;
  const shown =
    moneyCellText(field, record, format, surface === "record" ? "record" : "list") ?? exact;
  return (
    <NumberCell strong title={shown === exact ? undefined : exact}>
      {shown}
    </NumberCell>
  );
}

function NumberValue({
  def,
  field,
  record,
  value,
  muted = false,
  plain = false,
  digits,
}: {
  readonly def?: ResourceDef;
  readonly field: FieldDef;
  readonly record?: Row;
  readonly value: unknown;
  readonly muted?: boolean;
  readonly plain?: boolean;
  readonly digits?: number | undefined;
}) {
  const format = useFormat();
  const text = plain
    ? String(value)
    : numberCellText(field, value, record, { def, format, digits });
  if (muted) return <span className="block truncate text-text-secondary tabular-nums">{text}</span>;
  return <NumberCell>{text}</NumberCell>;
}

function RangesValue({
  field,
  value,
  empty,
}: {
  readonly field: FieldDef;
  readonly value: unknown;
  readonly empty: string | undefined;
}): ReactElement {
  const format = useFormat();
  const { runs, blank } = numberRuns(field, value);
  const number = format.numberFormat({ useGrouping: false });
  const parts = [
    ...runs.map(([from, to]) => (from === to ? number.format(from) : number.formatRange(from, to))),
    ...(blank && empty !== undefined ? [empty] : []),
  ];
  if (parts.length === 0) return <EmptyCell text={empty} />;
  const text = listText(format.locale, parts, { type: "unit", style: "short" });
  return <TextCell className="tabular-nums">{text}</TextCell>;
}

function barTone(tone: Tone | undefined): MeterTone | undefined {
  return tone === "positive" || tone === "negative" || tone === "warning" ? tone : undefined;
}

function ShareValue({
  def,
  field,
  record,
  value,
}: {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly record: Row;
  readonly value: number;
}): ReactElement {
  const label = useLabel();
  const tone = toneOf(field, record);
  const share = field.unit === "%" ? value / PERCENT : value;
  return <Meter value={share} label={label.field(def, field)} tone={barTone(tone)} />;
}

const PROGRESS_PAIRS: readonly (readonly [string, string])[] = [
  ["completed", "total"],
  ["done", "total"],
  ["value", "max"],
];

const PATH_SEPARATOR = ".";

function totalOf(field: FieldDef, record: Row): unknown {
  const total = field.totalField;
  if (total === undefined) return undefined;
  const owner = field.name.split(PATH_SEPARATOR).slice(0, -1);
  const sibling = owner.length === 0 ? undefined : get(record, [...owner, total]);
  return sibling ?? get(record, total);
}

function progressOf(
  field: FieldDef,
  record: Row,
  value: unknown,
): { readonly value: number; readonly max: number } | undefined {
  if (typeof value === "number") {
    const max = totalOf(field, record);
    return typeof max === "number" ? { value, max } : undefined;
  }
  if (!isRecord(value)) return undefined;
  for (const [done, total] of PROGRESS_PAIRS) {
    const left = value[done];
    const right = value[total];
    if (typeof left === "number" && typeof right === "number") return { value: left, max: right };
  }
  return undefined;
}

function ProgressValue({
  def,
  field,
  record,
  progress,
}: {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly record: Row;
  readonly progress: { readonly value: number; readonly max: number };
}): ReactElement {
  const label = useLabel();
  const format = useFormat();
  const surface = useCellSurface();
  const text =
    field.progressLabel === undefined
      ? undefined
      : fillTemplate(field.progressLabel, {
          value: format.number(progress.value),
          total: format.number(progress.max),
        });
  return (
    <Progress
      value={progress.value}
      max={progress.max}
      label={label.field(def, field)}
      tone={barTone(toneOf(field, record))}
      text={text}
      layout={text !== undefined && surface === "record" ? "stacked" : "inline"}
    />
  );
}

function Named({ field, value }: { readonly field: FieldDef; readonly value: string }): string {
  return namedText(field, value, useFormat());
}

const PERCENT = 100;

const END_KINDS: ReadonlySet<string> = new Set(["number", "money", "id", "year"]);

function TemplateLink({
  target,
  label,
  props,
  end,
}: {
  readonly target: LinkTarget;
  readonly label: string | undefined;
  readonly props: CellProps;
  readonly end: boolean;
}): ReactElement {
  const { fill } = useTimedTemplates(label !== undefined);
  const text = label === undefined ? undefined : fill(label, props.record, { def: props.def });
  const figure = end && label === undefined;
  return (
    <LinkAnchor
      target={target}
      slot="cell-link"
      className={cn(
        "flex min-w-0 items-center gap-0.5 rounded-sm outline-none hover:underline focus-visible:focus-inset",
        figure && "justify-end underline decoration-text-tertiary underline-offset-2",
      )}
    >
      <span className="min-w-0 truncate">
        {text === undefined ? <CellValue {...props} /> : text}
      </span>
    </LinkAnchor>
  );
}

const TONES: Readonly<Record<Tone, string>> = {
  positive: "text-success-foreground",
  negative: "text-destructive-foreground",
  warning: "text-warning-foreground",
  muted: "text-text-tertiary",
  strong: "font-semibold text-text-strong",
};

const CODE_FILTER = "code";
const RELATIVE_FILTER = "relative";

function momentOf(value: unknown): number | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const at = new Date(value).getTime();
  return Number.isNaN(at) ? undefined : at;
}

function RelativePart({ part }: { readonly part: TemplatePart }): ReactNode {
  const format = useFormat();
  const at = momentOf(part.value);
  const text = useMinute((now) =>
    at === undefined ? part.text : format.relative(at, new Date(now)),
  );
  const future = useMinute((now) => at !== undefined && at > now);
  if (at === undefined) return part.text;
  return (
    <span
      data-slot="cell-relative"
      data-tense={future ? "future" : "past"}
      className="inline-flex items-center gap-0.5 tabular-nums"
    >
      <HugeiconsIcon
        icon={future ? ArrowRight02Icon : ArrowLeft02Icon}
        strokeWidth={1.5}
        aria-hidden
        className="size-3 shrink-0 rtl:-scale-x-100"
      />
      {text}
    </span>
  );
}

function SublinePart({ part }: { readonly part: TemplatePart }): ReactNode {
  if (part.filters?.includes(RELATIVE_FILTER) === true) return <RelativePart part={part} />;
  if (part.filters?.includes(CODE_FILTER) === true)
    return (
      <span data-slot="cell-code" className="font-mono">
        {part.text}
      </span>
    );
  return part.text;
}

function Subline({
  def,
  field,
  record,
  template,
  parts,
}: {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly record: Row;
  readonly template: string;
  readonly parts: readonly TemplatePart[];
}): ReactElement {
  const tone = secondaryTone(def, template, record);
  const before = field.secondaryLayout === "before";
  return (
    <span
      data-slot={before ? "cell-lead" : "cell-subline"}
      data-tone={tone}
      className={cn(
        before ? "shrink-0 tabular-nums" : "truncate text-xs font-normal",
        field.secondaryLayout === "below" ? "min-w-0" : !before && "min-w-10 flex-1 basis-0",
        field.secondaryFormat === "code" && "font-mono",
        tone === undefined ? !before && "text-text-secondary" : TONES[tone],
      )}
    >
      {parts.map((part, index) => (
        <SublinePart key={index} part={part} />
      ))}
    </span>
  );
}

function RuledCell(props: CellProps): ReactElement {
  const { def, field, record } = props;
  const { statuses } = useSettings();
  const resolve = useLinkTarget();
  const templates = secondaryTemplates(field);
  const { parts: fill } = useTimedTemplates(templates.length > 0);
  const link = field.type === "list" ? undefined : fieldLink(field);
  const target = link === undefined ? undefined : resolve(link, record);
  const sublines = templates.flatMap((template, index) => {
    const parts = fill(template, record, { def, partial: true });
    return parts === undefined || parts.every((part) => part.text === "")
      ? []
      : [
          <Subline
            key={index}
            def={def}
            field={field}
            record={record}
            template={template}
            parts={parts}
          />,
        ];
  });
  const before = field.secondaryLayout === "before" && sublines.length > 0;
  const subline = sublines.length === 0 || before ? undefined : sublines;
  const below = subline !== undefined && field.secondaryLayout === "below";
  const kind = cellKind(def, field, statuses);
  const identity = below && target === undefined && kind === "primary";
  const inside = before && target === undefined && kind === "status";
  const value =
    target === undefined ? (
      <CellValue {...props} {...(identity && { subline })} {...(inside && { lead: sublines })} />
    ) : (
      <TemplateLink target={target} label={link?.label} props={props} end={END_KINDS.has(kind)} />
    );
  const led =
    before && !inside ? (
      <span data-slot="cell-led" className="flex min-w-0 items-baseline gap-1.5">
        {sublines}
        <span className="min-w-0 truncate">{value}</span>
      </span>
    ) : (
      value
    );
  const tone = toneOf(field, record);
  const items = secondaryItems(def, field, record);
  if (tone === undefined && subline === undefined && (items?.length ?? 0) === 0) return led;
  const toned =
    tone === undefined ? (
      led
    ) : (
      <span data-tone={tone} className={cn("min-w-0 truncate", TONES[tone])}>
        {led}
      </span>
    );
  if (items !== undefined && items.length > 0)
    return (
      <span data-slot="cell-secondary" className="flex min-w-0 items-center gap-1.5">
        <span className="min-w-0 shrink truncate">{toned}</span>
        {items.map((item) => (
          <Badge key={item} variant="secondary" className="shrink-0">
            {item}
          </Badge>
        ))}
      </span>
    );
  if (subline === undefined || identity) return toned;
  if (below) return <Stacked subline={subline}>{toned}</Stacked>;
  return (
    <span
      data-slot="cell-secondary"
      className="flex max-h-lh min-w-0 flex-wrap items-baseline gap-x-1.5 overflow-hidden"
    >
      <span className="min-w-0 max-w-full truncate">{toned}</span>
      {subline}
    </span>
  );
}

function Masked({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactElement;
}): ReactElement {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  if (shown) return children;
  return (
    <span data-slot="masked" className="flex min-w-0 items-center gap-1">
      <span aria-hidden className="text-text-tertiary tracking-widest">
        ••••••
      </span>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={t(($) => $.record.reveal, { field: label })}
        className="pointer-events-auto"
        onClick={(event) => {
          event.stopPropagation();
          setShown(true);
        }}
      >
        <HugeiconsIcon icon={ViewIcon} strokeWidth={1.5} />
      </Button>
    </span>
  );
}

function MaskedCell(given: CellProps): ReactElement {
  const label = useLabel();
  const field = onSurface(given.field, useCellSurface());
  const props = field === given.field ? given : { ...given, field };
  const { def, record } = props;
  const value = props.value === undefined ? record[field.name] : props.value;
  if (field.sensitive !== "masked" || isEmptyValue(value)) return <RuledCell {...props} />;
  const open = omit(field, ["sensitive"]);
  return (
    <Masked label={label.field(def, field)}>
      <RuledCell {...props} field={open} />
    </Masked>
  );
}

function OptionValue({
  field,
  record,
  value,
}: {
  readonly field: FieldDef;
  readonly record: Readonly<Record<string, unknown>>;
  readonly value: string | number;
}): ReactElement {
  const { options, loading } = useSourceOptions(field, record);
  const found = options.find((option) => String(option.value) === String(value));
  if (found !== undefined) return <TextCell>{found.label}</TextCell>;
  return (
    <TextCell className={cn(loading ? "text-text-tertiary" : "text-text-secondary")}>
      {loading ? String(value) : `#${String(value)}`}
    </TextCell>
  );
}

export function Cell(props: CellProps): ReactElement {
  const { def, field, record } = props;
  const preview = useSectionPreview();
  const peek = useFieldDisplay(def, field)?.peek;
  const id = record[def.idField];
  const owned = def.fields.includes(field) && (typeof id === "string" || typeof id === "number");
  if (peek === undefined || preview === undefined || !owned) return <MaskedCell {...props} />;
  return (
    <FieldPeek def={def} record={record} source={peek} preview={preview}>
      <MaskedCell {...props} />
    </FieldPeek>
  );
}

function CellValue({
  def,
  field,
  record,
  value: given,
  tree,
  locale,
  term,
  digits,
  subline,
  lead,
}: CellProps & { readonly subline?: ReactNode; readonly lead?: ReactNode }): ReactElement {
  const { statuses } = useSettings();
  const label = useLabel();
  const display = useFieldDisplay(def, field);
  const shownAs = display?.as;
  const found = cellKind(def, field, statuses);
  const kind = shownKind(found, display);
  const lines = display?.clamp?.lines;
  const registered = useFieldKind(field, def.name);
  const custom = kind !== found && registered?.builtIn === true ? undefined : registered;
  const format = useKindFormat(def.name);
  const { fill, derive } = useTimedTemplates(
    field.derive !== undefined || field.emptyText !== undefined || field.emptyHint !== undefined,
  );
  const rederived = field.derive !== undefined && Object.hasOwn(record, field.name);
  const own = field.derive === undefined ? record[field.name] : derive(def, field, record);
  const value = (given === undefined || rederived) && locale === undefined ? own : given;
  const text = useMinute(() => kindText(custom, value, field, format));
  if (locale !== undefined) return <LocaleCell value={value} />;
  if (kind === "primary")
    return (
      <PrimaryCell
        def={def}
        record={record}
        tree={tree}
        term={term}
        subline={subline}
        lines={lines}
      />
    );
  const standIn =
    kind === "image" && isBlank(field, value) ? standInCover(def, field, record) : undefined;
  if (standIn !== undefined) return <ImageCell value={standIn} label={label.field(def, field)} />;
  const emptyText =
    field.emptyText === undefined ? undefined : fill(field.emptyText, record, { def });
  if (isBlank(field, value) || (Array.isArray(value) && value.length === 0))
    return (
      <EmptyCell
        text={emptyText}
        hint={field.emptyHint === undefined ? undefined : fill(field.emptyHint, record, { def })}
      />
    );
  if (field.format === "ranges")
    return <RangesValue field={field} value={value} empty={emptyText} />;
  const joined = shownAs === "text" ? joinedText(def, field, value, label) : undefined;
  if (joined !== undefined)
    return (
      <span data-slot="joined-text" className="block whitespace-normal">
        {joined}
      </span>
    );
  const progress = field.format === "progress" ? progressOf(field, record, value) : undefined;
  if (progress !== undefined)
    return <ProgressValue def={def} field={field} record={record} progress={progress} />;
  if (
    field.options !== undefined &&
    field.options.kind !== "static" &&
    kind !== "relation" &&
    (typeof value === "string" || typeof value === "number")
  )
    return <OptionValue field={field} record={record} value={value} />;
  if (custom !== undefined && text !== undefined) {
    return (
      <KindCell
        kind={custom}
        text={text}
        def={def}
        field={field}
        record={record}
        value={value}
        format={format}
      />
    );
  }
  return (
    <ScalarValue
      kind={kind}
      def={def}
      field={field}
      record={record}
      value={value}
      given={given}
      digits={digits}
      lines={lines}
      lead={lead}
      plain={shownAs === "text"}
    />
  );
}

type ContentKind = Exclude<
  CellKind,
  | "id"
  | "year"
  | "relation"
  | "status"
  | "tag"
  | "money"
  | "number"
  | "date"
  | "datetime"
  | "primary"
>;

interface KindValueProps {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly record: Row;
  readonly value: unknown;
  readonly lines: number | undefined;
}

function ScalarValue({
  kind,
  def,
  field,
  record,
  value,
  given,
  digits,
  lines,
  lead,
  plain,
}: KindValueProps & {
  readonly kind: Exclude<CellKind, "primary">;
  readonly given: unknown;
  readonly digits: number | undefined;
  readonly lead: ReactNode;
  readonly plain: boolean;
}): ReactElement {
  switch (kind) {
    case "id":
      return (
        <NumberValue
          field={field}
          value={
            typeof value === "number" || typeof value === "string"
              ? prefixed(field, String(value))
              : value
          }
          muted
          plain
        />
      );
    case "year":
      return <NumberValue field={field} value={value} plain />;
    case "relation":
      return <Relation def={def} field={field} value={value} />;
    case "status":
    case "tag":
      return (
        <Enum
          def={def}
          field={field}
          record={record}
          value={value}
          status={kind === "status"}
          plain={plain}
          lead={lead}
        />
      );
    case "money":
      return (
        <Money
          field={field}
          record={given === undefined ? record : { ...record, [field.name]: value }}
        />
      );
    case "number":
      if (field.format === "share" && typeof value === "number")
        return <ShareValue def={def} field={field} record={record} value={value} />;
      return <NumberValue def={def} field={field} record={record} value={value} digits={digits} />;
    case "date": {
      const unit = periodUnit(field);
      return unit === undefined ? (
        <DateCell
          value={String(value)}
          time={false}
          year={field.dateStyle === "medium"}
          pattern={field.datePattern}
        />
      ) : (
        <PeriodCell value={String(value)} unit={unit} />
      );
    }
    case "datetime":
      return (
        <DateCell
          value={String(value)}
          time
          relative={field.format === "relative"}
          year={field.dateStyle === "medium"}
          seconds={field.timeStyle === "seconds"}
          pattern={field.datePattern}
        />
      );
    default:
      return (
        <ContentValue
          kind={kind}
          def={def}
          field={field}
          record={record}
          value={value}
          lines={lines}
        />
      );
  }
}

function ContentValue({
  kind,
  def,
  field,
  record,
  value,
  lines,
}: KindValueProps & { readonly kind: ContentKind }): ReactElement {
  const label = useLabel();
  const site = useSiteDomain();
  const apiOrigin = useApiOrigin();
  switch (kind) {
    case "email":
      return <EmailCell value={String(value)} person={!isOwnEmail(def, field)} />;
    case "phone":
      return <PhoneCell value={String(value)} />;
    case "code":
      return <Code def={def} field={field} value={value} />;
    case "boolean":
      return typeof value === "boolean" ? (
        <BooleanCell value={value} label={field.enumLabels?.[String(value)]} />
      ) : (
        <EmptyCell />
      );
    case "payment":
      return field.union !== undefined && isRecord(value) ? (
        <UnionCell def={def} field={field} union={field.union} value={value} />
      ) : (
        <EmptyCell />
      );
    case "list":
      return <ListCell def={def} field={field} value={value} />;
    case "chips":
      return <ChipsCell def={def} field={field} value={value} />;
    case "gallery":
      return <GalleryCell field={field} value={value} />;
    case "object":
      return embeddedDef(field) === undefined ? (
        <ObjectCell def={def} field={field} value={value} />
      ) : (
        <EmbeddedChip field={field} value={value} />
      );
    case "translation":
      return <TranslationCell field={field} value={value} />;
    case "longText":
      return (
        <TextCell
          className="text-text-secondary"
          lines={lines}
          title={replacedText(field, plainText(value))}
        >
          <Named field={field} value={replacedText(field, plainText(value))} />
        </TextCell>
      );
    case "json":
      if (isRecord(value) && isEvent(def)) return <EventCell def={def} record={record} verb fold />;
      return (
        <TextCell className="font-mono text-xs text-text-secondary">
          {JSON.stringify(value)}
        </TextCell>
      );
    case "image":
      return <ImageCell value={value} label={label.field(def, field)} />;
    case "url":
      if (trustedPicture(value, apiOrigin))
        return <ImageCell value={value} label={label.field(def, field)} />;
      return (
        <Sited site={site(def, field, value)}>
          <TextValue field={field} value={value} />
        </Sited>
      );
    case "color":
    case "custom":
    case "text":
      return (
        <Sited site={site(def, field, value)}>
          <TextValue field={field} value={value} lines={lines} />
        </Sited>
      );
    default: {
      const never: never = kind;
      return never;
    }
  }
}

function Code({
  def,
  field,
  value,
}: {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly value: unknown;
}): ReactElement {
  const label = useLabel();
  const text = plainText(value);
  const title =
    field.type === "enum" && (typeof value === "string" || typeof value === "number")
      ? label.enumValue(def, field, value)
      : text;
  return <CodeCell value={codeText(field, value)} title={title} />;
}

function trustedPicture(value: unknown, apiOrigin: string | undefined): boolean {
  const picture = pictureAddress(value);
  const allow = apiOrigin === undefined ? [] : [new URL(apiOrigin).hostname];
  return picture !== undefined && imageShow(picture, { allow }) === "inline";
}

function TextValue({
  field,
  value,
  lines,
}: {
  readonly field: FieldDef;
  readonly value: unknown;
  readonly lines?: number | undefined;
}) {
  const raw = plainText(value);
  if (webHref(raw) !== undefined) return <LinkCell value={raw} />;
  const moment = isoMoment(raw);
  if (moment !== undefined)
    return (
      <DateCell
        value={raw}
        time={moment === "datetime" && field.format !== "date"}
        year={field.dateStyle === "medium"}
        seconds={field.timeStyle === "seconds"}
        pattern={field.datePattern}
      />
    );
  const text = replacedText(field, raw);
  return (
    <TextCell lines={lines} title={text}>
      <Named field={field} value={text} />
    </TextCell>
  );
}
