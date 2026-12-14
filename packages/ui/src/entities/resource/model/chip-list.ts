import { isRecord } from "@admigo/core/primitives";
import type { FieldDef, ResourceDef } from "@admigo/core";
import type { FieldDisplay } from "@/shared/config";
import type { Formatters, Labels } from "@/shared/i18n";
import { displayPhone } from "@/shared/lib";
import { moneyOf } from "./money";
import { itemFace } from "./object-items";
import { itemSummary, linkLabel, listItems } from "./structure";
import type { ItemPart } from "./structure";
import type { TemplateFill } from "./use-template";

export const CHIPS_SHOWN = 2;

export interface ChipList {
  readonly titles: readonly string[];
  readonly images: readonly (string | undefined)[];
  readonly max: number;
}

export function partText(
  def: ResourceDef,
  part: ItemPart,
  label: Labels,
  format: Formatters,
): string {
  const { value } = part;
  switch (part.kind) {
    case "phone":
      return displayPhone(String(value), format.phoneCountry).text;
    case "enum":
      return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
        ? label.enumValue(def, part.field, value)
        : String(value);
    case "number": {
      const money =
        part.field.type === "money"
          ? moneyOf(part.field, { [part.field.name]: value }, format.currency)
          : undefined;
      if (money !== undefined && money.unit === undefined)
        return format.moneyIn(money.amount, money.currency, money.digits, money.sign);
      return typeof value === "number" ? format.number(value) : String(value);
    }
    case "date":
      return format.listDate(String(value));
    case "datetime":
      return format.listDateTime(String(value));
    case "link":
      return linkLabel(String(value));
    case "email":
    case "text":
      return String(value);
    default: {
      const never: never = part.kind;
      return never;
    }
  }
}

export function chipList(
  field: FieldDef,
  value: unknown,
  display: FieldDisplay | undefined,
  fill: TemplateFill,
  text: (part: ItemPart) => string,
): ChipList | undefined {
  const spec = display?.item;
  if (spec?.title !== undefined) {
    const faces = listItems(value).flatMap((item, index) => {
      if (!isRecord(item)) return [];
      const face = itemFace(spec, item, index, fill);
      return face.title === undefined ? [] : [{ title: face.title, image: face.image }];
    });
    return {
      titles: faces.map((face) => face.title),
      images: faces.map((face) => face.image),
      max: display?.limit ?? CHIPS_SHOWN,
    };
  }
  if (display?.as !== "chips") return undefined;
  const titles = listItems(value).flatMap((item) => {
    const summary = isRecord(item) ? undefined : itemSummary(field, item);
    return summary === undefined ? [] : [text(summary.lead)];
  });
  return { titles, images: [], max: display.limit ?? titles.length };
}
