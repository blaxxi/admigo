import { isRecord } from "@admigo/core/primitives";
import type { FieldDef } from "@admigo/core";
import type { ReactElement } from "react";
import { builtInKind } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import type { FieldKind, KindFormat, KindValueProps } from "@/shared/config";
import {
  defaultPhoneCountry,
  displayPhone,
  filledText,
  moneyFormatter,
  numberFormatter,
} from "@/shared/lib";
import { isGallery } from "../../model/gallery";
import { moneyOf } from "../../model/money";
import { periodUnit } from "../../model/period";
import { isPhone } from "../../model/presentation";
import { listShape } from "../../model/structure";
import { Money, Relation } from "./cell";
import { ChipsCell } from "./chips-cell";
import { DateCell, PeriodCell } from "./date-cell";
import { GalleryCell, ImageCell } from "./gallery-cell";
import { PhoneCell } from "./values";

type Row = Readonly<Record<string, unknown>>;

const NAMES = ["name", "title", "label"] as const;

function present(value: unknown): unknown {
  return value === null || value === undefined || value === "" ? undefined : value;
}

function rowText(value: unknown): string {
  if (!isRecord(value)) return String(value);
  const named = NAMES.map((name) => value[name]).find((part) => typeof part === "string");
  return typeof named === "string" ? named : String(value["id"] ?? "");
}

function listed(value: unknown): readonly unknown[] | undefined {
  return Array.isArray(value) ? value : undefined;
}

function dateText(value: string, format: KindFormat, time: boolean): string {
  return time ? format.dateTime(value) : format.date(value);
}

function isTags(field: FieldDef): boolean {
  return (
    field.type === "list" &&
    field.items !== undefined &&
    !isGallery(field) &&
    listShape(field) === "chips"
  );
}

function isRelation(field: FieldDef): boolean {
  return (
    field.type === "relation" &&
    !(
      field.relation !== undefined &&
      "polymorphic" in field.relation &&
      field.relation.polymorphic.location === "value"
    )
  );
}

function MoneyKind({ field, record, value }: KindValueProps<unknown>): ReactElement {
  return <Money field={field} record={{ ...record, [field.name]: value }} />;
}

function PhoneKind({ value }: KindValueProps<string>): ReactElement {
  return <PhoneCell value={value} />;
}

function DateKind({ field, value }: KindValueProps<string>): ReactElement {
  const unit = periodUnit(field);
  return unit === undefined ? (
    <DateCell
      value={value}
      time={false}
      relative={field.format === "relative"}
      year={field.dateStyle === "medium"}
      seconds={field.timeStyle === "seconds"}
      pattern={field.datePattern}
    />
  ) : (
    <PeriodCell value={value} unit={unit} />
  );
}

function DateTimeKind({ field, value }: KindValueProps<string>): ReactElement {
  return (
    <DateCell
      value={value}
      time
      relative={field.format === "relative"}
      year={field.dateStyle === "medium"}
      seconds={field.timeStyle === "seconds"}
      pattern={field.datePattern}
    />
  );
}

function RelationKind({ field, resource, value }: KindValueProps<unknown>): ReactElement {
  return <Relation def={resource} field={field} value={value} />;
}

function ImageKind({ field, resource, value }: KindValueProps<unknown>): ReactElement {
  const label = useLabel();
  if (isGallery(field)) return <GalleryCell field={field} value={value} />;
  return <ImageCell value={value} label={label.field(resource, field)} />;
}

function TagsKind({ field, resource, value }: KindValueProps<readonly unknown[]>): ReactElement {
  return <ChipsCell def={resource} field={field} value={value} />;
}

const money = builtInKind<unknown>({
  name: "money",
  match: (field) => field.type === "money",
  parse: present,
  text: (value, field, format) => {
    const shown = moneyOf(field, { [field.name]: value } satisfies Row, format.currency);
    if (shown === undefined) return String(value);
    if (shown.unit !== undefined)
      return `${numberFormatter(format.locale)(shown.amount)} ${shown.unit}`;
    return moneyFormatter(format.locale, shown.currency, {
      digits: shown.digits,
      ...(shown.sign === undefined ? {} : { sign: shown.sign }),
    })(shown.amount);
  },
  cell: MoneyKind,
});

const phone = builtInKind<string>({
  name: "phone",
  match: isPhone,
  parse: filledText,
  text: (value, _field, format) =>
    displayPhone(value, defaultPhoneCountry(format.locale, format.country)).text,
  cell: PhoneKind,
});

const date = builtInKind<string>({
  name: "date",
  match: (field) => field.type === "date" || (field.type === "datetime" && field.format === "date"),
  parse: filledText,
  text: (value, _field, format) => dateText(value, format, false),
  cell: DateKind,
});

const dateTime = builtInKind<string>({
  name: "datetime",
  match: (field) => field.type === "datetime" && field.format !== "date",
  parse: filledText,
  text: (value, _field, format) => dateText(value, format, true),
  cell: DateTimeKind,
});

const relation = builtInKind<unknown>({
  name: "relation",
  match: isRelation,
  parse: (value) =>
    isRecord(value) || typeof value === "string" || typeof value === "number" ? value : undefined,
  text: rowText,
  cell: RelationKind,
});

const image = builtInKind<unknown>({
  name: "image",
  match: (field) => field.type === "image" || isGallery(field),
  parse: present,
  text: (value) =>
    (listed(value) ?? [value])
      .map((item) => (isRecord(item) ? String(item["url"] ?? "") : String(item)))
      .join(", "),
  cell: ImageKind,
});

const tags = builtInKind<readonly unknown[]>({
  name: "tags",
  match: isTags,
  parse: listed,
  text: (value) => value.map(rowText).join(", "),
  cell: TagsKind,
});

export const BUILT_IN_CELL_KINDS: readonly FieldKind[] = [
  money,
  phone,
  date,
  dateTime,
  relation,
  image,
  tags,
];
