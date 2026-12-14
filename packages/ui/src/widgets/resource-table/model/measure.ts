import { isRecord } from "@admigo/core/primitives";
import type { FieldDef, ResourceDef, TemplateOptions } from "@admigo/core";
import { countryName, fractionDigits, textWidth, themeFont, webHref } from "@/shared/lib";
import { isCountryField } from "@/features/edit-record";
import {
  cellText,
  dataShape,
  embeddedDef,
  eventChange,
  eventPlan,
  eventSubject,
  eventTarget,
  fieldText,
  imageSource,
  isEvent,
  isoMoment,
  isHierarchical,
  chipList,
  itemSummary,
  itemText,
  joinedText,
  partText,
  linkedRefs,
  listItems,
  recordId,
  recordFace,
  titleField,
  unionParts,
  relationResource,
  onSurface,
  secondaryLines,
  secondaryTemplates,
} from "@/entities/resource";
import type { ItemPart, TemplateFill } from "@/entities/resource";
import type { FieldDisplay } from "@/shared/config";
import type { Formatters, Labels } from "@/shared/i18n";
import { sizingKind } from "./columns";
import type { ColumnSpec, Row } from "./columns";
import {
  contentWidth,
  headerWidth as headerFloor,
  idealWidth,
  snugWidth,
  widestWidth,
} from "./sizing";

export interface MeasureContext {
  readonly def: ResourceDef;
  readonly names?: readonly string[];
  readonly related: (resource: string) => ResourceDef | undefined;
  readonly cached?: (resource: string, id: string | number) => unknown;
  readonly ancestors?: (resource: string, id: string | number) => readonly string[] | undefined;
  readonly format: Formatters;
  readonly label: Labels;
  readonly family: string;
  readonly now: Date;
  readonly fonts: number;
  readonly locale: string;
  readonly title?: (row: Row) => string | undefined;
  readonly trailing?: (field: string, row: Row) => readonly string[];
  readonly buttons?: ReadonlySet<string>;
  readonly display?: Readonly<Record<string, FieldDisplay>>;
  readonly fill?: TemplateFill;
}

interface Run {
  readonly text: string;
  readonly font: string;
  readonly extra: number;
  readonly tabular?: boolean;
}

const SWATCH = 18;
const SHORT_KEY = 12;
const BODY = "400 13px";
const STRONG = "500 13px";
const SMALL = "500 12px";
const HEADER = "500 12px";
const HEADER_ICON = 28;
const SORT_PAD = 12;
const AVATAR = 26;
const CHIP = 30;
const ANCESTOR = 96;
const PATH = "400 12px";
const PATH_STEP = 16;
const GLYPH = 20;
const TAG = 24;
const IMAGE_TAG = 32;
const CHIP_GAP = 4;
const CHIPS_SHOWN = 2;
const MARK = 22;
const MONO = "400 12px";
const SUBLINE = "400 12px";
const CHECK = 14;
const FALLBACK_TAG = 28;
const NOTE = "400 12px";
const THUMB = 32;
const GAP = 6;
const TRAIL_GAP = 8;
const TRAIL_PAD = 14;
const BUTTON_PAD = 20;
const LINK_ICON = 14;
const FLAG = 16;
const REGION = /^[A-Za-z]{2}$/u;
const RELATIVE_GLYPH = 14;
const RELATIVE_FILTER = /\|\s*relative\b/u;

export interface TableFonts {
  readonly family: string;
  readonly mono: string;
}

export function tableFonts(): TableFonts {
  return {
    family: themeFont("--admigo-font-sans", "sans-serif"),
    mono: themeFont("--admigo-font-mono", "monospace"),
  };
}

function width(run: Run, family: string, mono: string, fonts: number): number {
  const font = `${run.font} ${run.font === MONO ? mono : family}`;
  return (
    textWidth({ text: run.text, font, ...(run.tabular === true ? { tabular: true } : {}) }, fonts) +
    run.extra
  );
}

function noteWidth(note: ItemPart | undefined, ctx: MeasureContext, mono: string): number {
  if (note === undefined) return 0;
  const { value } = note;
  const text =
    note.kind === "enum" &&
    (typeof value === "string" || typeof value === "number" || typeof value === "boolean")
      ? ctx.label.enumValue(ctx.def, note.field, value)
      : String(value);
  return GAP + width({ text, font: NOTE, extra: 0 }, ctx.family, mono, ctx.fonts);
}

function pathWidth(target: ResourceDef, record: Row, ctx: MeasureContext, mono: string): number {
  if (!isHierarchical(target)) return 0;
  const names = ctx.ancestors?.(target.name, String(recordId(target, record)));
  if (names === undefined) return ANCESTOR;
  if (names.length === 0) return 0;
  return width(
    { text: names.join(""), font: PATH, extra: names.length * PATH_STEP },
    ctx.family,
    mono,
    ctx.fonts,
  );
}

function related(target: ResourceDef, record: Row, ctx: MeasureContext, mono: string): Run {
  return {
    text: recordFace(target, record, ctx.locale).title ?? "",
    font: SMALL,
    extra: CHIP + pathWidth(target, record, ctx, mono),
  };
}

const ARROW = 20;

const EVENT_CHIP_FLOOR = 200;

function eventChip(row: Row, ctx: MeasureContext, mono: string): Run | undefined {
  const { def } = ctx;
  const plan = eventPlan(def, dataShape(def, ctx.related));
  const names = ctx.names ?? [];
  const target = eventTarget(def, plan, row, names) ?? eventSubject(def, plan, row, names);
  const targetDef = target === undefined ? undefined : ctx.related(target.resource);
  const known = target === undefined ? undefined : ctx.cached?.(target.resource, target.id);
  if (targetDef === undefined || !isRecord(known)) return undefined;
  const chip = related(targetDef, known, ctx, mono);
  return { text: chip.text, font: SMALL, extra: chip.extra };
}

function eventRun(row: Row, ctx: MeasureContext, mono: string): Run | undefined {
  const { def } = ctx;
  const plan = eventPlan(def, dataShape(def, ctx.related));
  const names = ctx.names ?? [];
  const target = eventTarget(def, plan, row, names) ?? eventSubject(def, plan, row, names);
  const change = eventChange(def, row);
  const targetDef = target === undefined ? undefined : ctx.related(target.resource);
  const known = target === undefined ? undefined : ctx.cached?.(target.resource, target.id);
  const chip =
    targetDef !== undefined && isRecord(known)
      ? related(targetDef, known, ctx, mono)
      : { text: "", font: SMALL, extra: 0 };
  if (target === undefined && change === undefined) return undefined;
  const states = change === undefined ? "" : `${change.from}${change.to}`;
  return {
    text: `${chip.text}${states}`,
    font: SMALL,
    extra: chip.extra + (change === undefined ? 0 : ARROW + 2 * GLYPH + 3 * GAP),
  };
}

function run(
  column: ColumnSpec,
  row: Row,
  ctx: MeasureContext,
  mono: string,
  digits?: number,
): Run | undefined {
  const value = column.read(row);
  const { format, label, def } = ctx;
  const joined =
    ctx.display?.[column.field.name]?.as === "text"
      ? joinedText(def, column.field, value, label)
      : undefined;
  if (joined !== undefined) return { text: joined, font: BODY, extra: 0 };
  const chips = chipRuns(column, row, ctx);
  if (chips !== undefined)
    return {
      text: chips.map((chip) => chip.text).join(""),
      font: SMALL,
      extra: chips.reduce((sum, chip) => sum + chip.extra, CHIP_GAP * (chips.length - 1)),
    };
  const shown = cellText(
    column.kind,
    column.field,
    { ...row, [column.field.name]: value },
    { def, format, label, now: ctx.now, digits },
  );
  switch (column.kind) {
    case "primary": {
      const face = recordFace(def, row, ctx.locale);
      const named = face.title ?? ctx.title?.(row);
      if (named === undefined) return { text: `#${String(face.id)}`, font: STRONG, extra: 0 };
      if (face.title === undefined) return { text: named, font: STRONG, extra: AVATAR };
      return { text: face.title, font: STRONG, extra: AVATAR };
    }
    case "relation": {
      const resource = relationResource(column.field);
      const target = resource === undefined ? undefined : ctx.related(resource);
      const known =
        resource !== undefined && (typeof value === "string" || typeof value === "number")
          ? ctx.cached?.(resource, value)
          : value;
      if (target !== undefined && isRecord(known)) return related(target, known, ctx, mono);
      if (target === undefined)
        return value === undefined || value === null || String(value).length > SHORT_KEY
          ? undefined
          : { text: `#${String(value)}`, font: SMALL, extra: CHIP };
      if (!isRecord(value)) return undefined;
      return related(target, value, ctx, mono);
    }
    case "status":
    case "tag":
      return shown === undefined
        ? undefined
        : {
            text: shown,
            font: column.kind === "status" ? BODY : SMALL,
            extra: column.kind === "status" ? GLYPH : TAG,
          };
    case "number":
      if (shown === undefined && typeof value === "number")
        return { text: format.number(value, digits), font: BODY, extra: 0, tabular: true };
      return shown === undefined ? undefined : { text: shown, font: BODY, extra: 0, tabular: true };
    case "money":
    case "id":
    case "year":
    case "date":
    case "datetime":
    case "phone":
      return shown === undefined ? undefined : { text: shown, font: BODY, extra: 0, tabular: true };
    case "code":
      return shown === undefined ? undefined : { text: shown, font: MONO, extra: 0 };
    case "image":
      return imageSource(value) === undefined ? undefined : { text: "", font: BODY, extra: THUMB };
    case "color":
      return shown === undefined ? undefined : { text: shown, font: BODY, extra: SWATCH };
    case "payment": {
      if (!isRecord(value) || column.field.union === undefined) return undefined;
      const parts = unionParts(column.field.union, value);
      const lead = parts.lead === undefined ? [parts.label ?? ""] : [];
      return {
        text: [...lead, ...parts.texts.map((part) => part.text)].join(" "),
        font: BODY,
        extra: (parts.lead === undefined ? 0 : MARK) + parts.texts.length * GAP,
      };
    }
    case "boolean":
      return { text: "", font: BODY, extra: CHECK };
    case "object": {
      const embedded = embeddedDef(column.field);
      if (embedded !== undefined && isRecord(value)) return related(embedded, value, ctx, mono);
      const summary = itemSummary(
        { ...column.field, items: { ...column.field, type: "object" } },
        value,
      );
      if (summary === undefined) return undefined;
      const parts = [
        summary.lead,
        ...(summary.note === undefined ? [] : [summary.note]),
        ...summary.rest,
      ];
      return {
        text: parts.map((part) => partText(def, part, label, format)).join(" · "),
        font: BODY,
        extra: 0,
      };
    }
    case "json":
      return isRecord(value) && isEvent(def) ? eventRun(row, ctx, mono) : undefined;
    case "gallery":
      return Array.isArray(value) && value.length > 0
        ? { text: "", font: BODY, extra: THUMB + (value.length > 1 ? TAG : 0) }
        : undefined;
    case "list": {
      const items = listItems(value);
      const first = items[0] === undefined ? undefined : itemSummary(column.field, items[0]);
      if (first === undefined) return undefined;
      return {
        text: itemText(first, format.phoneCountry),
        font: BODY,
        extra:
          (first.mark === undefined ? 0 : MARK + GAP) +
          (items.length > 1 ? TAG + GAP : 0) +
          noteWidth(first.note, ctx, mono),
        tabular: first.lead.kind === "phone",
      };
    }
    case "translation": {
      const text = fieldText(column.field, value, ctx.locale);
      return text === undefined ? undefined : { text, font: BODY, extra: FALLBACK_TAG };
    }
    default:
      if (typeof value === "string" && REGION.test(value) && showsCountry(column.field, ctx))
        return { text: countryName(format.locale, value), font: BODY, extra: FLAG + GAP };
      return shown === undefined ? undefined : textRun(value, shown);
  }
}

function showsCountry(field: FieldDef, ctx: MeasureContext): boolean {
  const named = ctx.display?.[field.name]?.kind;
  return named === undefined ? isCountryField(field) : named === "country";
}

function textRun(value: unknown, text: string): Run {
  const raw = String(value);
  if (webHref(raw) !== undefined) return { text, font: BODY, extra: LINK_ICON };
  return { text, font: BODY, extra: 0, ...(isoMoment(raw) === undefined ? {} : { tabular: true }) };
}

export interface Measured {
  readonly ideal: number;
  readonly widest: number;
  readonly content: number;
  readonly snug?: number;
  readonly whole?: boolean;
  readonly least?: number;
  readonly header?: number;
}

function chipRuns(column: ColumnSpec, row: Row, ctx: MeasureContext): readonly Run[] | undefined {
  const value = column.read(row);
  if (column.kind === "chips") {
    const refs = linkedRefs(value);
    return refs.length === 0
      ? undefined
      : withMore(
          refs.slice(0, CHIPS_SHOWN).map((ref) => ({ text: ref.title, font: SMALL, extra: TAG })),
          refs.length > CHIPS_SHOWN,
        );
  }
  if (column.kind !== "list" || ctx.fill === undefined) return undefined;
  const list = chipList(column.field, value, ctx.display?.[column.field.name], ctx.fill, (part) =>
    partText(ctx.def, part, ctx.label, ctx.format),
  );
  if (list === undefined || list.titles.length === 0) return undefined;
  return withMore(
    list.titles.slice(0, list.max).map((text, index) => ({
      text,
      font: SMALL,
      extra: list.images[index] === undefined ? TAG : IMAGE_TAG,
    })),
    list.titles.length > list.max,
  );
}

function relativeStyle(ctx: MeasureContext): NonNullable<TemplateOptions["format"]> {
  return ({ value, style }) =>
    style === "relative" && (typeof value === "string" || typeof value === "number")
      ? ctx.format.relative(value, ctx.now)
      : undefined;
}

function withMore(chips: readonly Run[], more: boolean): readonly Run[] {
  return more ? [...chips, { text: "", font: SMALL, extra: TAG }] : chips;
}

function leastChips(column: ColumnSpec, rows: readonly Row[], ctx: MeasureContext): readonly Run[] {
  return rows.flatMap((row) => chipRuns(column, row, ctx) ?? []);
}

const INLINE_GAP = 6;

function inlineRun(column: ColumnSpec, row: Row, ctx: MeasureContext): Run | undefined {
  if (column.field.secondaryLayout === "below" || column.field.secondaryLayout === "before")
    return undefined;
  const field = onSurface(column.field, "list");
  const format = relativeStyle(ctx);
  const parts = secondaryTemplates(field).flatMap((template) =>
    secondaryLines({ ...field, secondary: template }, row, format).map((text) => ({
      text,
      glyph: RELATIVE_FILTER.test(template) ? RELATIVE_GLYPH : 0,
    })),
  );
  if (parts.length === 0) return undefined;
  return {
    text: parts.map((part) => part.text).join(" "),
    font: column.field.secondaryFormat === "code" ? MONO : SUBLINE,
    extra: parts.reduce((sum, part) => sum + INLINE_GAP + part.glyph, 0),
  };
}

function sublineRuns(column: ColumnSpec, row: Row, ctx: MeasureContext): readonly Run[] {
  if (column.field.secondaryLayout !== "below") return [];
  const field = onSurface(column.field, "list");
  const format = relativeStyle(ctx);
  return secondaryTemplates(field).flatMap((template) =>
    secondaryLines({ ...field, secondary: template }, row, format).map((text) => ({
      text,
      font: column.field.secondaryFormat === "code" ? MONO : SUBLINE,
      extra:
        (column.kind === "primary" ? AVATAR : 0) +
        (RELATIVE_FILTER.test(template) ? RELATIVE_GLYPH : 0),
    })),
  );
}

function leadWidth(column: ColumnSpec, row: Row, ctx: MeasureContext, mono: string): number {
  if (column.field.secondaryLayout !== "before") return 0;
  const text = secondaryLines(onSurface(column.field, "list"), row, relativeStyle(ctx)).join(" ");
  if (text === "") return 0;
  const font = column.field.secondaryFormat === "code" ? MONO : BODY;
  return width({ text, font, extra: GAP, tabular: true }, ctx.family, mono, ctx.fonts);
}

export function measureIdeal(
  column: ColumnSpec,
  header: string,
  rows: readonly Row[],
  ctx: MeasureContext,
  mono: string,
): Measured {
  const headerWidth = width(
    {
      text: header,
      font: HEADER,
      extra: HEADER_ICON + (column.sortable ? SORT_PAD : 0),
    },
    ctx.family,
    mono,
    ctx.fonts,
  );
  const digits =
    column.kind === "number"
      ? (column.field.fractionDigits ?? fractionDigits(rows.map(column.read)))
      : undefined;
  const trail = (row: Row): number => {
    const labels = ctx.trailing?.(column.field.name, row) ?? [];
    return labels.reduce(
      (sum, text) =>
        sum +
        TRAIL_GAP +
        width({ text, font: SMALL, extra: TRAIL_PAD }, ctx.family, mono, ctx.fonts),
      0,
    );
  };
  const lines = rows.map((row) => ({
    main: run(column, row, ctx, mono, digits),
    subs: sublineRuns(column, row, ctx),
    inline: inlineRun(column, row, ctx),
    tail: trail(row) + leadWidth(column, row, ctx, mono),
  }));
  const runs = lines.flatMap(({ main }) => (main === undefined ? [] : [main]));
  const button = ctx.buttons?.has(column.field.name) === true ? BUTTON_PAD : 0;
  const contents = lines.flatMap(({ main, subs, inline, tail }) => {
    const beside = inline === undefined ? 0 : width(inline, ctx.family, mono, ctx.fonts);
    const lead =
      main === undefined ? tail : width(main, ctx.family, mono, ctx.fonts) + button + beside + tail;
    const widths = [
      ...(lead > 0 ? [lead] : []),
      ...subs.map((sub) => width(sub, ctx.family, mono, ctx.fonts)),
    ];
    return widths.length === 0 ? [] : [Math.max(...widths)];
  });
  const untitled =
    titleField(ctx.def) === undefined && rows.every((row) => ctx.title?.(row) === undefined);
  const kind = column.kind === "primary" && untitled ? "id" : sizingKind(column);
  const whole = column.kind === "list" && runs.some((measured) => measured.tabular === true);
  const leasts = [
    ...leastChips(column, rows, ctx),
    ...(column.kind === "json" && isEvent(ctx.def)
      ? rows.flatMap((row) => {
          const chip = eventChip(row, ctx, mono);
          return chip === undefined ? [] : [chip];
        })
      : []),
  ].map((measured) =>
    Math.min(
      width(measured, ctx.family, mono, ctx.fonts),
      column.kind === "json" ? EVENT_CHIP_FLOOR : Infinity,
    ),
  );
  const buttonLeast = button > 0 && contents.length > 0 ? [Math.max(...contents)] : [];
  const least =
    leasts.length > 0 || buttonLeast.length > 0
      ? contentWidth(0, [...leasts, ...buttonLeast])
      : undefined;
  return {
    ideal: idealWidth(kind, headerWidth, contents),
    widest: widestWidth(kind, headerWidth, contents),
    content: contentWidth(headerWidth, contents),
    snug: snugWidth(headerWidth, contents),
    header: headerFloor(headerWidth),
    ...(whole ? { whole } : {}),
    ...(least === undefined ? {} : { least }),
  };
}

export function ratchetIdeals(
  previous: ReadonlyMap<string, Measured>,
  next: ReadonlyMap<string, Measured>,
): ReadonlyMap<string, Measured> {
  let grown = false;
  const merged = new Map<string, Measured>();
  for (const [id, fresh] of next) {
    const kept = previous.get(id);
    if (
      kept !== undefined &&
      fresh.whole === kept.whole &&
      (fresh.least ?? 0) <= (kept.least ?? 0) &&
      fresh.ideal <= kept.ideal &&
      fresh.widest <= kept.widest &&
      fresh.content <= kept.content &&
      (fresh.snug ?? 0) <= (kept.snug ?? 0) &&
      (fresh.header ?? 0) <= (kept.header ?? 0)
    ) {
      merged.set(id, kept);
      continue;
    }
    grown = true;
    merged.set(
      id,
      kept === undefined
        ? fresh
        : {
            ideal: Math.max(kept.ideal, fresh.ideal),
            widest: Math.max(kept.widest, fresh.widest),
            content: Math.max(kept.content, fresh.content),
            snug: Math.max(kept.snug ?? 0, fresh.snug ?? 0),
            ...(fresh.whole === true || kept.whole === true ? { whole: true } : {}),
            ...(fresh.least === undefined && kept.least === undefined
              ? {}
              : { least: Math.max(kept.least ?? 0, fresh.least ?? 0) }),
            ...(fresh.header === undefined && kept.header === undefined
              ? {}
              : { header: Math.max(kept.header ?? 0, fresh.header ?? 0) }),
          },
    );
  }
  return grown || merged.size !== previous.size ? merged : previous;
}
