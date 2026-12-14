import { isEmptyValue } from "@admigo/core/primitives";
import { evaluateRule } from "@admigo/core";
import type { AdminResource, FieldDef, Id, ResourceDef } from "@admigo/core";
import { get } from "es-toolkit/compat";
import type { ReactElement, ReactNode } from "react";
import { Markdown } from "@/shared/ui/rich";
import { GalleryManager } from "@/features/manage-gallery";
import {
  MessageThread,
  threadPlan,
  EmbeddedCard,
  embeddedDef,
  galleryImages,
} from "@/entities/resource";
import type { useTemplate } from "@/entities/resource";
import { recordSettings, useSettings } from "@/shared/config";
import type { FieldDisplay, RecordSectionSlot } from "@/shared/config";
import type { LabelSurface, useLabel } from "@/shared/i18n";
import { Button } from "@/shared/ui/shadcn";
import { Disclosure } from "@/shared/ui/blocks";
import type { RecordLayout, RecordSection } from "../model/layout";
import { nestedField } from "../model/nested";
import { useRecordTab } from "../model/use-record-tab";
import { Facts, Section } from "./record-header";
import type { FactGroup } from "./record-header";
import { RelatedCounts } from "./related-counts";
import { CatalogSection } from "./catalog-section";
import { ListSection, OBJECT_LISTS, PresentedItems, PresentedList } from "./record-lists";
import { ItemsTable, ObjectFacts, flat } from "./record-items";
import { ClampedProse, TranslatedSection } from "./section-view";

const SURFACE: LabelSurface = "record";

type Row = Readonly<Record<string, unknown>>;

export interface SectionScope {
  readonly def: ResourceDef;
  readonly layout: RecordLayout;
  readonly record: Row;
  readonly limit: number;
  readonly heading: string | undefined;
  readonly label: ReturnType<typeof useLabel>;
  readonly fill: ReturnType<typeof useTemplate>;
  readonly resource: AdminResource | undefined;
  readonly recordId: Id | undefined;
  readonly fields: ReturnType<typeof useSettings>["fields"];
  readonly context: { readonly resource: string; readonly id: string; readonly record: Row };
  readonly find: (name: string) => ResourceDef | undefined;
}

export function autoSection(scope: SectionScope, section: RecordSection): ReactNode {
  const { def, record, heading, label, resource, recordId, fields } = scope;
  const value = record[section.field.name];
  const presented = fields?.[def.name]?.[section.field.name]?.as;
  if (section.field.catalog !== undefined && resource !== undefined && recordId !== undefined)
    return (
      <CatalogSection
        key={section.field.name}
        def={def}
        resource={resource}
        field={section.field}
        record={record}
        parentId={recordId}
      />
    );
  if (
    isEmptyValue(value) &&
    section.field.emptyText !== undefined &&
    presented !== undefined &&
    OBJECT_LISTS.has(presented)
  )
    return <PresentedList key={section.field.name} def={def} field={section.field} value={[]} />;
  if (
    isEmptyValue(value) &&
    section.field.emptyText !== undefined &&
    (section.kind === "items" || section.kind === "list")
  )
    return (
      <Section key={section.field.name} title={label.field(def, section.field, SURFACE)}>
        <p data-slot="record-list-empty" className="text-sm text-text-secondary">
          {section.field.emptyText}
        </p>
      </Section>
    );
  if (isEmptyValue(value)) return null;
  if (typeof value === "string" && heading !== undefined && flat(value) === flat(heading))
    return null;
  return filledSection(scope, section, value, presented);
}

function filledSection(
  scope: SectionScope,
  section: RecordSection,
  value: unknown,
  presented: FieldDisplay["as"],
): ReactNode {
  const { def, layout, record, limit, label, fill, resource, recordId, fields } = scope;
  if ((section.kind === "list" || section.kind === "items") && threadPlan(section.field)) {
    return (
      <Section
        key={section.field.name}
        title={label.field(def, section.field, SURFACE)}
        count={Array.isArray(value) ? value.length : undefined}
      >
        <MessageThread def={def} field={section.field} value={value} />
      </Section>
    );
  }
  if (
    (section.kind === "list" || section.kind === "items" || section.kind === "gallery") &&
    presented !== undefined &&
    OBJECT_LISTS.has(presented)
  ) {
    return <PresentedList key={section.field.name} def={def} field={section.field} value={value} />;
  }
  if (section.kind === "list" && presented !== "table") {
    return (
      <ListSection
        key={section.field.name}
        def={def}
        field={section.field}
        value={value}
        limit={limit}
        resource={resource}
        parentId={recordId}
      />
    );
  }
  if (section.kind === "gallery") {
    return recordId === undefined || resource === undefined ? null : (
      <Section
        key={section.field.name}
        title={label.field(def, section.field, SURFACE)}
        count={galleryImages(section.field, value).length}
      >
        <GalleryManager
          resource={resource}
          recordId={recordId}
          field={section.field}
          value={value}
        />
      </Section>
    );
  }
  if (section.kind === "object") {
    return (
      <Section key={section.field.name} title={label.field(def, section.field, SURFACE)}>
        {embeddedDef(section.field) === undefined ? (
          <ObjectFacts def={def} field={section.field} value={value} />
        ) : (
          <EmbeddedCard field={section.field} value={value} />
        )}
      </Section>
    );
  }
  if (section.kind === "items" || section.kind === "list") {
    return (
      <ItemsTable
        key={section.field.name}
        def={def}
        layout={layout}
        field={section.field}
        record={record}
        value={value}
        limit={limit}
      />
    );
  }
  if (section.field.type === "translatable") {
    return (
      <TranslatedSection
        key={section.field.name}
        title={label.field(def, section.field, SURFACE)}
        field={section.field}
        value={value}
        clamp={fields?.[def.name]?.[section.field.name]?.clamp}
      />
    );
  }
  const described = fields?.[def.name]?.[section.field.name]?.description;
  const note = described === undefined ? undefined : fill(described, record, { def });
  return typeof value === "string" ? (
    <Section
      key={section.field.name}
      title={label.field(def, section.field, SURFACE)}
      {...(note === undefined ? {} : { description: note })}
    >
      {section.field.format === "markdown" || section.field.format === "html" ? (
        <Markdown
          html={section.field.format === "html"}
          citations={section.field.markers === "citations"}
          className="max-w-[72ch]"
        >
          {value}
        </Markdown>
      ) : (
        <ClampedProse clamp={fields?.[def.name]?.[section.field.name]?.clamp} text={value} />
      )}
    </Section>
  ) : null;
}

function slotFilling(scope: SectionScope, slot: RecordSectionSlot): ReactNode {
  const { def, layout, record, label, fields, context, find } = scope;
  if (slot.counts !== undefined) return <RelatedCounts record={record} items={slot.counts} />;
  if (slot.fields !== undefined) {
    const resolve = (path: string) => nestedField(def, path, find) ?? [];
    const joined = new Map<string, FactGroup>();
    const listed: { readonly path: string; readonly field: FieldDef }[] = [];
    const quoted: string[] = [];
    const chosen = slot.fields.flatMap((entry) => {
      if (typeof entry === "string") {
        const shown = fields?.[def.name]?.[entry]?.as;
        if (shown === "quote") {
          quoted.push(entry);
          return [];
        }
        const only = nestedField(def, entry, find);
        if (
          only !== undefined &&
          only.type === "list" &&
          shown !== undefined &&
          OBJECT_LISTS.has(shown)
        ) {
          listed.push({ path: entry, field: only });
          return [];
        }
        return resolve(entry);
      }
      const [lead, ...rest] = entry.fields.flatMap(resolve);
      if (lead === undefined) return [];
      joined.set(lead.name, { label: entry.label, rest });
      return [lead];
    });
    const facts =
      chosen.length === 0 ? null : (
        <Facts
          def={def}
          layout={{ ...layout, status: undefined, facts: chosen }}
          record={record}
          timeline={false}
          joined={joined}
          labels={slot.labels !== false}
        />
      );
    const quotes = quoted.flatMap((path) => {
      const text: unknown = get(record, path);
      return typeof text === "string" && text.trim() !== "" ? [{ path, text }] : [];
    });
    if (listed.length === 0 && quotes.length === 0) return facts;
    return (
      <div className="flex min-w-0 flex-col gap-3">
        {facts}
        {quotes.map(({ path, text }) => (
          <blockquote
            key={path}
            data-slot="field-quote"
            className="border-s-2 border-border ps-3 text-sm/6 break-words whitespace-pre-wrap text-text"
          >
            {text}
          </blockquote>
        ))}
        {listed.map(({ path, field }) => (
          <PresentedItems
            key={path}
            field={field}
            value={get(record, path)}
            shown={fields?.[def.name]?.[path]}
            title={typeof slot.title === "string" ? slot.title : label.field(def, field, SURFACE)}
          />
        ))}
      </div>
    );
  }
  return slot.render(context);
}

export function slotSection(scope: SectionScope, slot: RecordSectionSlot): ReactElement | null {
  const { def, record, fill, context } = scope;
  if (slot.visibleWhen !== undefined && !evaluateRule(slot.visibleWhen, { ...record })) return null;
  const title = typeof slot.title === "function" ? slot.title(context) : slot.title;
  const tone =
    typeof slot.tone === "function"
      ? slot.tone(context)
      : typeof slot.tone === "string" || slot.tone === undefined
        ? slot.tone
        : slot.tone.find((rule) => evaluateRule(rule.when, { ...record }))?.tone;
  const description =
    typeof slot.description === "function"
      ? slot.description(context)
      : slot.description === undefined
        ? undefined
        : fill(slot.description, record, { def });
  const folded = slot.fields === undefined ? undefined : slot.collapsed;
  const content =
    folded === undefined ? (
      slotFilling(scope, slot)
    ) : (
      <Disclosure title={folded} className="[&_[data-slot=disclosure-trigger]]:text-sm">
        {slotFilling(scope, slot)}
      </Disclosure>
    );
  return title === undefined || title === false ? (
    <div key={`slot:${slot.id}`} data-slot="record-section" className="flex min-w-0 flex-col">
      {content}
    </div>
  ) : (
    <Section
      key={`slot:${slot.id}`}
      title={title}
      {...(description === undefined ? {} : { description })}
      {...(tone === undefined ? {} : { tone })}
      {...(slot.icon === undefined ? {} : { icon: slot.icon })}
      {...(slot.actions === undefined && slot.more === undefined
        ? {}
        : {
            action: (
              <>
                {typeof slot.actions === "function" ? slot.actions(context) : slot.actions}
                {slot.more === undefined ? null : <TabLink def={def} {...slot.more} />}
              </>
            ),
          })}
    >
      {content}
    </Section>
  );
}

function TabLink({
  def,
  label,
  tab,
}: {
  readonly def: ResourceDef;
  readonly label: string;
  readonly tab: string;
}): ReactElement {
  const { records } = useSettings();
  const { setTab } = useRecordTab();
  const first = recordSettings(records, def.name).tabs?.[0]?.id;
  return (
    <Button variant="ghost" size="sm" onClick={() => setTab(tab === first ? undefined : tab)}>
      {label}
    </Button>
  );
}
