import type { LabelSurface } from "@/shared/i18n";
import { isRecord } from "@admigo/core/primitives";
import type { AdminResource, FieldDef, Id, ResourceDef } from "@admigo/core";
import { useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { EmbeddedItemActions, EmbeddedItemAdd, EmbeddedItemToggles } from "@/features/edit-record";
import { ObjectList, ListItem, useListSummaries } from "@/entities/resource";
import { useSettings } from "@/shared/config";
import type { FieldDisplay } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import { QUIET_CHIP } from "@/shared/ui/data";
import { Button } from "@/shared/ui/shadcn";
import { Section } from "./record-header";

const SURFACE: LabelSurface = "record";

const TOKEN_LENGTH = 16;

const TOKEN_TYPES: ReadonlySet<FieldDef["type"]> = new Set(["string", "enum"]);

function tokens(field: FieldDef, value: unknown): readonly string[] | undefined {
  if (field.items === undefined || !TOKEN_TYPES.has(field.items.type) || !Array.isArray(value))
    return undefined;
  const texts = value.filter((item): item is string => typeof item === "string" && item !== "");
  return texts.length === value.length && texts.every((text) => text.length <= TOKEN_LENGTH)
    ? texts
    : undefined;
}

export function ListSection({
  def,
  field,
  value,
  limit,
  resource,
  parentId,
}: {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly value: unknown;
  readonly limit: number;
  readonly resource?: AdminResource | undefined;
  readonly parentId?: Id | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  const label = useLabel();
  const [all, setAll] = useState(false);
  const items = useListSummaries(field, value);
  const editable =
    resource !== undefined && parentId !== undefined && field.itemOperations !== undefined;
  const raw = Array.isArray(value) ? value : [];
  if (items.length === 0 && !editable) return null;
  if (editable && field.itemOperations?.toggle === true)
    return (
      <Section title={label.field(def, field, SURFACE)} count={items.length}>
        <EmbeddedItemToggles resource={resource} field={field} parentId={parentId} items={value} />
      </Section>
    );
  const shown = all ? items : items.slice(0, limit);
  const short = tokens(field, value);
  if (short !== undefined) {
    return (
      <Section title={label.field(def, field, SURFACE)} count={short.length}>
        <ul data-slot="record-tokens" className="flex flex-wrap gap-1.5">
          {short.map((text) => (
            <li key={text} className={QUIET_CHIP}>
              {field.items?.type === "enum" && field.items !== undefined
                ? label.enumValue(def, field.items, text)
                : text}
            </li>
          ))}
        </ul>
      </Section>
    );
  }
  const add =
    editable && resource !== undefined && parentId !== undefined ? (
      <EmbeddedItemAdd resource={resource} field={field} parentId={parentId} items={value} />
    ) : undefined;
  return (
    <Section
      title={label.field(def, field, SURFACE)}
      count={items.length}
      {...(all || items.length <= limit
        ? add === undefined
          ? {}
          : { action: add }
        : {
            action: (
              <>
                <Button variant="link" size="sm" onClick={() => setAll(true)}>
                  {t(($) => $.record.showAll, { count: items.length })}
                </Button>
                {add}
              </>
            ),
          })}
    >
      <ul data-slot="record-list" className="flex flex-col">
        {shown.map(({ key, summary }, index) => {
          const item: unknown = raw[index];
          return (
            <li
              key={key}
              className="flex items-center gap-2 border-b border-border-subtle py-1.5 text-sm last:border-b-0 last:pb-0"
            >
              <ListItem def={def} field={field} summary={summary} detailed />
              {editable && resource !== undefined && parentId !== undefined && isRecord(item) ? (
                <EmbeddedItemActions
                  resource={resource}
                  field={field}
                  parentId={parentId}
                  item={item}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

export const OBJECT_LISTS: ReadonlySet<NonNullable<FieldDisplay["as"]>> = new Set([
  "chips",
  "cards",
  "disclosure",
  "numbered",
]);

export function PresentedItems({
  field,
  value,
  shown,
  title,
}: {
  readonly field: FieldDef;
  readonly value: unknown;
  readonly shown: FieldDisplay | undefined;
  readonly title: string;
}): ReactElement {
  const items = (Array.isArray(value) ? value : []).map((item: unknown) =>
    isRecord(item) ? item : { value: item },
  );
  const as = shown?.as;
  return (
    <ObjectList
      label={title}
      items={items}
      item={shown?.item ?? { title: "{value}" }}
      {...(field.items?.fields === undefined ? {} : { fields: field.items.fields })}
      as={as === "chips" || as === "cards" || as === "disclosure" ? as : "numbered"}
      {...(shown?.limit === undefined ? {} : { limit: shown.limit })}
      {...(field.emptyText === undefined ? {} : { empty: field.emptyText })}
    />
  );
}

export function PresentedList({
  def,
  field,
  value,
}: {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly value: unknown;
}): ReactElement {
  const label = useLabel();
  const { fields } = useSettings();
  const title = label.field(def, field, SURFACE);
  const count = Array.isArray(value) && value.length > 0 ? value.length : undefined;
  return (
    <Section title={title} count={count}>
      <PresentedItems
        field={field}
        value={value}
        shown={fields?.[def.name]?.[field.name]}
        title={title}
      />
    </Section>
  );
}
