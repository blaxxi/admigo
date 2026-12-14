import { isEmptyValue } from "@admigo/core/primitives";
import type { ResourceDef } from "@admigo/core";
import { Fragment } from "react";
import type { ReactElement } from "react";
import { useTemplate } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { useSettings } from "@/shared/config";
import type { RecordSectionSlot } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import type { LabelSurface } from "@/shared/i18n";
import { idOf } from "@/shared/lib";
import type { RecordLayout, SectionKind } from "../model/layout";
import { Section, SectionSummaryProvider } from "./record-header";
import { Disclosure } from "@/shared/ui/blocks";
import { OperationSections } from "./operation-section";
import { autoSection, slotSection } from "./record-sections";
import type { SectionScope } from "./record-sections";

const SURFACE: LabelSurface = "record";

type Row = Readonly<Record<string, unknown>>;

function everything(): boolean {
  return true;
}

export function Sections({
  def,
  layout,
  record,
  limit,
  kinds,
  heading,
  column = "main",
  pick = everything,
}: {
  readonly def: ResourceDef;
  readonly layout: RecordLayout;
  readonly record: Row;
  readonly limit: number;
  readonly kinds: readonly SectionKind[];
  readonly heading?: string;
  readonly column?: "main" | "side";
  readonly pick?: (name: string) => boolean;
}): ReactElement {
  const label = useLabel();
  const fill = useTemplate();
  const admin = useAdmin();
  const { sections, fields } = useSettings();
  const resource = admin.resources.find((candidate) => candidate.def === def);
  const recordId = idOf(record[def.idField]);
  const own = sections?.[def.name];
  const context = { resource: def.name, id: String(recordId ?? ""), record };
  const find = (name: string) => admin.findResource(name)?.def;
  const scope: SectionScope = {
    def,
    layout,
    record,
    limit,
    heading,
    label,
    fill,
    resource,
    recordId,
    fields,
    context,
    find,
  };
  const slotted = (slot: RecordSectionSlot) => slotSection(scope, slot);
  const slots = (own?.add ?? []).filter(
    (slot) => (slot.column ?? "main") === column && pick(slot.id),
  );
  const borrowed = new Set(
    (own?.add ?? []).flatMap((slot) =>
      (slot.fields ?? [])
        .flatMap((entry) => (typeof entry === "string" ? [entry] : entry.fields))
        .map((path) => (path.includes(".") ? path.slice(0, path.indexOf(".")) : path)),
    ),
  );
  const drawable =
    column === "side"
      ? []
      : layout.sections.filter(
          (section) => pick(section.field.name) && !borrowed.has(section.field.name),
        );
  const shown = drawable.filter((section) => kinds.includes(section.kind));
  const anchored = new Set(drawable.map((section) => section.field.name));
  const main = kinds.includes("items") || column === "side";
  return (
    <>
      {shown.map((section) => {
        const replace = own?.replace?.[section.field.name];
        const render = typeof replace === "function" ? replace : replace?.render;
        const whenEmpty = typeof replace === "object" && replace.whenEmpty === true;
        const value = record[section.field.name];
        const placed = { ...context, field: section.field.name, value };
        const toned = typeof replace === "object" ? replace.tone : undefined;
        const tone = typeof toned === "function" ? toned(placed) : toned;
        const summary = section.field.surfaces?.record?.summary;
        const summed =
          summary === undefined ? undefined : fill(summary, record, { def, partial: true });
        const drawn =
          render === undefined ? (
            <SectionSummaryProvider value={summed}>
              {autoSection(scope, section)}
            </SectionSummaryProvider>
          ) : isEmptyValue(value) && !whenEmpty ? null : (
            <Section
              title={label.field(def, section.field, SURFACE)}
              {...(tone === undefined ? {} : { tone })}
            >
              {render(placed)}
            </Section>
          );
        const collapsed = fields?.[def.name]?.[section.field.name]?.collapsed;
        return (
          <Fragment key={section.field.name}>
            {slots.filter((slot) => slot.before === section.field.name).map(slotted)}
            {collapsed === undefined || drawn === null ? (
              drawn
            ) : (
              <Disclosure title={collapsed} className="[&_[data-slot=disclosure-trigger]]:text-sm">
                {drawn}
              </Disclosure>
            )}
            {slots.filter((slot) => slot.after === section.field.name).map(slotted)}
          </Fragment>
        );
      })}
      {main
        ? slots
            .filter(
              (slot) =>
                (slot.after === undefined || !anchored.has(slot.after)) &&
                (slot.before === undefined || !anchored.has(slot.before)),
            )
            .map(slotted)
        : null}
      {main && column === "main" ? (
        <OperationSections def={def} layout={layout} record={record} limit={limit} pick={pick} />
      ) : null}
    </>
  );
}
