import type { FieldDef, Query, ResourceDef } from "@admigo/core";
import { once } from "es-toolkit";
import { memoByIdentity } from "@/shared/lib/runtime/memo";
import { appFormat, createFormatters } from "@/shared/i18n";
import type { AppFormat, Formatters } from "@/shared/i18n";
import type { Rule } from "./threads";
import type { LifecycleTimelineSetting } from "./lifecycle";
import type { OperationSectionSource } from "./sections";
import type { ResourceIconName } from "./icon-names";
import type { ComponentType, ReactElement, ReactNode } from "react";

export type KindFilterOp = Query["filters"][number]["op"];

type Row = Readonly<Record<string, unknown>>;

export interface KindContext {
  readonly resource: string | undefined;
}

export interface KindFormat extends KindContext, AppFormat {
  readonly country: string;
}

export interface KindValueProps<V> {
  readonly value: V;
  readonly text: string;
  readonly field: FieldDef;
  readonly resource: ResourceDef;
  readonly record: Row;
  readonly format: KindFormat;
}

export interface KindOption {
  readonly value: string;
  readonly label: string;
}

export interface KindInputProps<V> {
  readonly id: string;
  readonly value: V | null;
  readonly field: FieldDef;
  readonly label: string;
  readonly options: readonly KindOption[];
  readonly invalid: boolean;
  readonly describedBy: string | undefined;
  readonly compact: boolean;
  readonly inline: boolean;
  readonly format: KindFormat;
  readonly values: Readonly<Record<string, unknown>>;
  readonly onChange: (value: V | null) => void;
  readonly onBlur: () => void;
}

export interface KindFilterProps<V> {
  readonly value: V | undefined;
  readonly operator: KindFilterOp;
  readonly field: FieldDef;
  readonly format: KindFormat;
  readonly onChange: (value: V | undefined) => void;
  readonly onCommit: (value: V) => void;
}

export function kindFormat(formats: Formatters, resource: string | undefined): KindFormat {
  return { ...appFormat(formats), resource, country: formats.phoneCountry };
}

export const defaultKindFormat = once(() =>
  kindFormat(
    createFormatters({
      locale: "en",
      currency: "USD",
      browser: ["en-US"],
      format: { locale: "en-US", timeZone: "UTC" },
    }),
    undefined,
  ),
);

export type KindIcon = ComponentType<{ readonly className?: string }>;

export interface KindDefinition<V> {
  readonly name: string;
  readonly parse: (value: unknown) => V | undefined;
  readonly text: (value: V, field: FieldDef, format: KindFormat) => string;
  readonly match?: (field: FieldDef, context: KindContext) => boolean;
  readonly icon?: KindIcon;
  readonly cell?: ComponentType<KindValueProps<V>>;
  readonly value?: ComponentType<KindValueProps<V>>;
  readonly input?: ComponentType<KindInputProps<V>>;
  readonly validate?: (value: V | null, field: FieldDef, format: KindFormat) => string | undefined;
  readonly filter?: {
    readonly operators?: readonly KindFilterOp[];
    readonly input?: ComponentType<KindFilterProps<V>>;
  };
}

export interface FieldKind {
  readonly name: string;
}

type ItemLink = Exclude<NonNullable<FieldDef["link"]>, string>;

export interface ItemTemplatePart {
  readonly text: string;
  readonly when: Rule;
}

export type ItemTemplate = string | readonly (string | ItemTemplatePart)[];

export type ObjectListVariant = "chips" | "cards" | "disclosure" | "numbered";

export interface ObjectListItem {
  readonly title?: ItemTemplate;
  readonly secondary?: ItemTemplate;
  readonly image?: string;
  readonly quote?: ItemTemplate;
  readonly meta?: ItemTemplate;
  readonly marker?: string;
  readonly link?: string | ItemLink;
  readonly links?: readonly ItemLink[];
}

export interface SiteSetting {
  readonly domain: (value: unknown) => string | undefined;
}

export type FaviconProvider = "google" | ((domain: string) => string);

export interface FieldDisplay {
  readonly kind?: string | false;
  readonly site?: SiteSetting | false;
  readonly fit?: "contain" | "cover";
  readonly as?: "text" | "chip" | "quote" | "table" | ObjectListVariant;
  readonly item?: ObjectListItem;
  readonly columns?: readonly string[];
  readonly limit?: number;
  readonly peek?: OperationSectionSource;
  readonly timeline?: LifecycleTimelineSetting | boolean;
  readonly clamp?: {
    readonly chars?: number;
    readonly lines?: number;
    readonly more?: string;
  };
  readonly collapsed?: string;
  readonly description?: string;
  readonly width?: number;
  readonly actions?: readonly string[];
  readonly links?: readonly CellLink[];
  readonly header?: false;
  readonly icon?: ResourceIconName;
  readonly opens?: string;
  readonly pinnedFilter?: boolean;
  readonly filterBounds?: FilterBounds;
}

export type CellLink = Pick<
  NonNullable<ResourceDef["links"]>[number],
  "label" | "href" | "to" | "when"
>;

export interface FilterBounds {
  readonly gte: string;
  readonly lte: string;
}

export function unboundedFields<F extends { readonly name: string }>(
  fields: readonly F[],
  settings: FieldSettings | undefined,
  resource: string,
): readonly F[] {
  const own = settings?.[resource] ?? {};
  return fields.filter((field) => own[field.name]?.filterBounds === undefined);
}

export type FieldSettings = Readonly<Record<string, Readonly<Record<string, FieldDisplay>>>>;

export interface ShownValue {
  readonly value: unknown;
  readonly fallback: ReactNode;
  readonly field: FieldDef;
  readonly resource: ResourceDef;
  readonly record: Row;
  readonly format: KindFormat;
}

export interface EditedValue {
  readonly id: string;
  readonly value: unknown;
  readonly field: FieldDef;
  readonly label: string;
  readonly options: readonly KindOption[];
  readonly invalid: boolean;
  readonly describedBy: string | undefined;
  readonly compact: boolean;
  readonly inline: boolean;
  readonly format: KindFormat;
  readonly values: Readonly<Record<string, unknown>>;
  readonly onChange: (value: unknown) => void;
  readonly onBlur: () => void;
}

export interface FilteredValue {
  readonly value: unknown;
  readonly operator: KindFilterOp;
  readonly field: FieldDef;
  readonly format: KindFormat;
  readonly onChange: (value: unknown) => void;
  readonly onCommit: (value: unknown) => void;
}

export interface KindParts {
  readonly name: string;
  readonly native: boolean;
  readonly builtIn: boolean;
  readonly match: ((field: FieldDef, context: KindContext) => boolean) | undefined;
  readonly text: (value: unknown, field: FieldDef, format: KindFormat) => string | undefined;
  readonly Icon: KindIcon | undefined;
  readonly Cell: ComponentType<ShownValue> | undefined;
  readonly Value: ComponentType<ShownValue> | undefined;
  readonly Input: ComponentType<EditedValue> | undefined;
  readonly validate:
    ((value: unknown, field: FieldDef, format?: KindFormat) => string | undefined) | undefined;
  readonly operators: readonly KindFilterOp[] | undefined;
  readonly Filter: ComponentType<FilteredValue> | undefined;
}

const PARTS = Symbol.for("admigo.field-kind");

function shown<V>(
  kind: KindDefinition<V>,
  Part: ComponentType<KindValueProps<V>> | undefined,
): ComponentType<ShownValue> | undefined {
  if (Part === undefined) return undefined;
  return function KindValue({
    value,
    fallback,
    field,
    resource,
    record,
    format,
  }: ShownValue): ReactNode {
    const parsed = kind.parse(value);
    if (parsed === undefined) return fallback;
    return (
      <Part
        value={parsed}
        text={kind.text(parsed, field, format)}
        field={field}
        resource={resource}
        record={record}
        format={format}
      />
    );
  };
}

function edited<V>(
  kind: KindDefinition<V>,
  Part: ComponentType<KindInputProps<V>> | undefined,
): ComponentType<EditedValue> | undefined {
  if (Part === undefined) return undefined;
  return function KindInput({ value, ...props }: EditedValue): ReactElement {
    return <Part {...props} value={kind.parse(value) ?? null} />;
  };
}

function filtered<V>(
  kind: KindDefinition<V>,
  Part: ComponentType<KindFilterProps<V>> | undefined,
): ComponentType<FilteredValue> | undefined {
  if (Part === undefined) return undefined;
  return function KindFilter({ value, ...props }: FilteredValue): ReactElement {
    return <Part {...props} value={kind.parse(value)} />;
  };
}

function partsFor<V>(kind: KindDefinition<V>, native: boolean): FieldKind {
  const name = kind.name.trim();
  if (name === "") throw new Error("A field kind needs a name.");
  const validate = kind.validate;
  const parts: KindParts = {
    name,
    native,
    builtIn: native,
    match: kind.match,
    text: (value, field, format) => {
      const parsed = kind.parse(value);
      return parsed === undefined ? undefined : kind.text(parsed, field, format);
    },
    Icon: kind.icon,
    Cell: shown(kind, kind.cell),
    Value: shown(kind, kind.value ?? kind.cell),
    Input: edited(kind, kind.input),
    validate:
      validate === undefined
        ? undefined
        : (value, field, format) => {
            const parsed = value === null || value === undefined ? null : kind.parse(value);
            if (parsed === undefined) return undefined;
            try {
              return validate(parsed, field, format ?? defaultKindFormat());
            } catch {
              return undefined;
            }
          },
    operators: kind.filter?.operators,
    Filter: filtered(kind, kind.filter?.input),
  };
  return Object.freeze(Object.defineProperty({ name }, PARTS, { value: parts }));
}

export function defineKind<V>(kind: KindDefinition<V>): FieldKind {
  return partsFor(kind, false);
}

export function builtInKind<V>(kind: KindDefinition<V>): FieldKind {
  return partsFor(kind, true);
}

function isParts(value: unknown): value is KindParts {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof Reflect.get(value, "name") === "string" &&
    typeof Reflect.get(value, "text") === "function"
  );
}

function partsOf(kind: FieldKind): KindParts | undefined {
  const parts: unknown = Reflect.get(kind, PARTS);
  return isParts(parts) ? parts : undefined;
}

function layered(top: KindParts, base: KindParts): KindParts {
  return {
    name: top.name,
    native: top.native && base.native,
    builtIn: top.builtIn || base.builtIn,
    match: top.match ?? base.match,
    text: top.text,
    Icon: top.Icon ?? base.Icon,
    Cell: top.Cell ?? base.Cell,
    Value: top.Value ?? base.Value,
    Input: top.Input ?? base.Input,
    validate: top.validate ?? base.validate,
    operators: top.operators ?? base.operators,
    Filter: top.Filter ?? base.Filter,
  };
}

export function composeKinds(
  own: readonly FieldKind[],
  builtIn: readonly FieldKind[],
): readonly KindParts[] {
  const byName = new Map<string, KindParts>();
  for (const kind of [...builtIn, ...own]) {
    const parts = partsOf(kind);
    if (parts === undefined) continue;
    const earlier = byName.get(parts.name);
    byName.set(parts.name, earlier === undefined ? parts : layered(parts, earlier));
  }
  const owned = new Set(own.map((kind) => kind.name));
  return [...byName.values()].toSorted(
    (left, right) => Number(owned.has(right.name)) - Number(owned.has(left.name)),
  );
}

function matches(parts: KindParts, field: FieldDef, context: KindContext): boolean {
  try {
    return parts.match?.(field, context) === true;
  } catch {
    return false;
  }
}

export interface KindLookup {
  readonly kinds?: readonly KindParts[] | undefined;
  readonly fields?: FieldSettings | undefined;
  readonly statuses: Readonly<Record<string, unknown>>;
}

export const findKind = memoByIdentity(function findKind(
  lookup: KindLookup,
  field: FieldDef,
  resource: string | undefined,
): KindParts | undefined {
  const named = resource === undefined ? undefined : lookup.fields?.[resource]?.[field.name]?.kind;
  const kinds = lookup.kinds ?? [];
  if (named === false) return undefined;
  if (named !== undefined) return kinds.find((parts) => parts.name === named);
  if (resource !== undefined && lookup.statuses[`${resource}.${field.name}`] !== undefined) {
    return undefined;
  }
  return kinds.find((parts) => matches(parts, field, { resource }));
});

export function kindText(
  parts: KindParts | undefined,
  value: unknown,
  field: FieldDef,
  format: KindFormat,
): string | undefined {
  if (parts === undefined) return undefined;
  try {
    return parts.text(value, field, format);
  } catch {
    return undefined;
  }
}

export function ownText(
  parts: KindParts | undefined,
  value: unknown,
  field: FieldDef,
  format: KindFormat,
): string | undefined {
  return parts?.native === true ? undefined : kindText(parts, value, field, format);
}
