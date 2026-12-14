import { evaluateRule } from "@admigo/core";
import type { FieldDef, ResourceDef } from "@admigo/core";
import { useCallback, useMemo } from "react";
import type { ItemTemplate, ObjectListItem } from "@/shared/config";
import { useTemplate } from "./use-template";
import type { TemplateFill } from "./use-template";

type Row = Readonly<Record<string, unknown>>;

export interface ItemFace {
  readonly title: string | undefined;
  readonly secondary: string | undefined;
  readonly image: string | undefined;
  readonly quote: string | undefined;
  readonly meta: string | undefined;
  readonly marker: string;
}

const SEPARATOR = " · ";

function itemText(
  template: ItemTemplate | undefined,
  item: Row,
  fill: TemplateFill,
): string | undefined {
  if (template === undefined) return undefined;
  const parts = (typeof template === "string" ? [template] : template).flatMap((part) => {
    if (typeof part === "string") return fill(part, item) ?? [];
    return evaluateRule(part.when, { ...item }) ? (fill(part.text, item) ?? []) : [];
  });
  return parts.length === 0 ? undefined : parts.join(SEPARATOR);
}

export function itemFace(
  spec: ObjectListItem,
  item: Row,
  index: number,
  fill: TemplateFill,
): ItemFace {
  return {
    title: itemText(spec.title, item, fill),
    secondary: itemText(spec.secondary, item, fill),
    image: itemText(spec.image, item, fill),
    quote: itemText(spec.quote, item, fill),
    meta: itemText(spec.meta, item, fill),
    marker: itemText(spec.marker, item, fill) ?? String(index + 1),
  };
}

function itemDef(fields: readonly FieldDef[]): ResourceDef {
  return {
    name: "",
    label: "",
    path: "",
    idField: "",
    fields,
    operations: { list: false, get: false, create: false, update: false, delete: false },
  };
}

export function useItemFill(fields: readonly FieldDef[] | undefined): TemplateFill {
  const template = useTemplate();
  const def = useMemo(() => (fields === undefined ? undefined : itemDef(fields)), [fields]);
  return useCallback(
    (text, record) => template(text, record, def === undefined ? undefined : { def }),
    [template, def],
  );
}
