import type { FieldDef, ResourceDef } from "@admigo/core";
import { useMemo } from "react";
import { recordSettings, useSettings } from "@/shared/config";
import type { RecordHeaderItem, RecordSectionSlot } from "@/shared/config";
import { useAdmin } from "@/shared/api";
import { railPlan } from "./layout";
import { nestedField } from "./nested";
import type { RailPlan, RecordLayout } from "./layout";

export function chosenPlan(
  def: ResourceDef,
  plan: RailPlan,
  facts: readonly string[] | undefined,
  find: (name: string) => ResourceDef | undefined = () => undefined,
): RailPlan {
  if (facts === undefined) return plan;
  const chosen = new Set(facts);
  const open = (field: FieldDef) => !chosen.has(field.name);
  return {
    ...plan,
    facts: facts.flatMap((name) => nestedField(def, name, find) ?? []),
    details: [...plan.facts, ...plan.details].filter(open),
    contact: plan.contact.filter(open),
    meta: plan.meta.filter(open),
  };
}

export function sectionedPlan(
  plan: RailPlan,
  slots: readonly RecordSectionSlot[],
  header: readonly RecordHeaderItem[] = [],
): RailPlan {
  const read = slots.flatMap((slot) =>
    (slot.fields ?? []).flatMap((entry) => (typeof entry === "string" ? [entry] : entry.fields)),
  );
  const through = new Set(
    read.flatMap((path) => (path.includes(".") ? [path.slice(0, path.indexOf("."))] : [])),
  );
  const placed = new Set([
    ...read,
    ...through,
    ...header.map((item) => (typeof item === "string" ? item : item.field)),
  ]);
  if (placed.size === 0) return plan;
  return {
    ...plan,
    relations: plan.relations.filter((field) => !through.has(field.name)),
    details: plan.details.filter((field) => !placed.has(field.name)),
  };
}

export function useRailPlan(def: ResourceDef, layout: RecordLayout): RailPlan {
  const { statuses, records, sections } = useSettings();
  const admin = useAdmin();
  const { facts, header } = recordSettings(records, def.name);
  const slots = sections?.[def.name]?.add;
  return useMemo(
    () =>
      sectionedPlan(
        chosenPlan(
          def,
          railPlan(def, layout, statuses),
          facts,
          (name) => admin.findResource(name)?.def,
        ),
        slots ?? [],
        header,
      ),
    [def, layout, statuses, facts, admin, slots, header],
  );
}
