import type { FieldDef, ResourceDef } from "@admigo/core";
import { CreditCardIcon } from "@hugeicons/core-free-icons";
import type { ReactElement } from "react";
import { useSettings } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import { BrandMarkIcon } from "../brand-mark";

type Union = NonNullable<FieldDef["union"]>;
type Row = Readonly<Record<string, unknown>>;

const DIGIT_TAIL = /^\^\\d\{\d\}\$$/;
const MASK = "••••";
const SHOWN_TYPES: ReadonlySet<FieldDef["type"]> = new Set(["string", "integer", "number"]);

export function unionVariant(union: Union, value: Row): Union["variants"][number] | undefined {
  const tag = union.discriminator === undefined ? undefined : value[union.discriminator];
  return union.variants.find((variant) => variant.value === tag) ?? union.variants[0];
}

function isDigitTail(field: FieldDef): boolean {
  return field.constraints?.pattern !== undefined && DIGIT_TAIL.test(field.constraints.pattern);
}

export interface UnionParts {
  readonly lead: FieldDef | undefined;
  readonly label: string | undefined;
  readonly texts: readonly { readonly key: string; readonly text: string }[];
}

export function unionParts(union: Union, value: Row): UnionParts {
  const variant = unionVariant(union, value);
  const parts = (variant?.fields ?? []).filter((part) => present(value, part));
  const lead = parts.find((part) => part.type === "enum");
  return {
    lead,
    label: variant?.label,
    texts: parts
      .filter((part) => part !== lead && SHOWN_TYPES.has(part.type))
      .map((part) => {
        const raw = String(value[part.name]);
        return { key: part.name, text: isDigitTail(part) ? `${MASK} ${raw}` : raw };
      }),
  };
}

function present(value: Row, part: FieldDef): boolean {
  const raw = value[part.name];
  return raw !== null && raw !== undefined && raw !== "";
}

export function UnionCell({
  def,
  field,
  union,
  value,
}: {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly union: Union;
  readonly value: Row;
}): ReactElement {
  const label = useLabel();
  const { marks } = useSettings();
  const { lead, label: variantLabel, texts } = unionParts(union, value);
  const leadValue = lead === undefined ? undefined : String(value[lead.name]);
  const fieldMarks =
    lead === undefined ? undefined : marks[`${def.name}.${field.name}.${lead.name}`];
  const leadLabel =
    lead === undefined || leadValue === undefined
      ? (variantLabel ?? "")
      : label.enumValue(def, lead, leadValue);
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-text">
      {lead !== undefined && fieldMarks !== undefined && leadValue !== undefined ? (
        <BrandMarkIcon mark={fieldMarks[leadValue]} label={leadLabel} fallback={CreditCardIcon} />
      ) : (
        <span className="shrink-0">{leadLabel}</span>
      )}
      {texts.map((part) => (
        <span key={part.key} className="truncate tabular-nums">
          {part.text}
        </span>
      ))}
    </span>
  );
}
