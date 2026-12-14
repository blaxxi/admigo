import type { FieldDef, ResourceDef } from "@admigo/core";
import { Link01Icon } from "@hugeicons/core-free-icons";
import { cn } from "cn";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useSettings } from "@/shared/config";
import { useFormat, useLabel } from "@/shared/i18n";
import { displayPhone, safeHref } from "@/shared/lib";
import { CountBadge } from "@/shared/ui/data";
import { CopyButton } from "@/shared/ui/identity";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/shared/ui/shadcn";
import { BrandMarkIcon } from "../brand-mark";
import { itemSummary, linkHandle, listItems } from "../../model/structure";
import type { ItemPart, ItemSummary } from "../../model/structure";
import { chipList, partText } from "../../model/chip-list";
import { useTemplate } from "../../model/use-template";
import { ItemChipsCell, useFittingItems } from "./chips-cell";
import { EmptyCell } from "./values";

const CODE_FORMATS: ReadonlySet<string> = new Set(["identifier", "code"]);

const LINK =
  "truncate rounded-sm outline-none transition-colors duration-instant hover:text-text-strong hover:underline focus-visible:focus-inset";

function stop(event: { stopPropagation: () => void }): void {
  event.stopPropagation();
}

function usePartText(): (def: ResourceDef, part: ItemPart) => string {
  const label = useLabel();
  const format = useFormat();
  return (def, part) => partText(def, part, label, format);
}

function Lead({
  part,
  text,
  marked,
}: {
  readonly part: ItemPart;
  readonly text: string;
  readonly marked: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const format = useFormat();
  const value = String(part.value);
  switch (part.kind) {
    case "phone":
      return (
        <a
          href={displayPhone(value, format.phoneCountry).uri ?? `tel:${value}`}
          className={cn(LINK, "tabular-nums")}
          onClick={stop}
        >
          {text}
        </a>
      );
    case "email":
      return (
        <a href={`mailto:${value}`} className={LINK} onClick={stop}>
          {text}
        </a>
      );
    case "link": {
      const href = safeHref(value);
      if (href === undefined) return <span className="truncate">{text}</span>;
      const shown = marked ? linkHandle(value) : text;
      return (
        <a
          href={href}
          target="_blank"
          rel="noreferrer noopener"
          aria-label={t(($) => $.lists.opens, { value: shown })}
          className={LINK}
          onClick={stop}
        >
          {shown}
        </a>
      );
    }
    default:
      return <span className="truncate">{text}</span>;
  }
}

export function ListItem({
  def,
  field,
  summary,
  detailed = false,
}: {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly summary: ItemSummary;
  readonly detailed?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { marks } = useSettings();
  const text = usePartText();
  const { lead, mark, note, rest } = summary;
  const leadText = text(def, lead);
  const copyable = detailed && (lead.kind === "phone" || lead.kind === "email");
  return (
    <span data-slot="list-item" className="group/item flex min-w-0 items-center gap-1.5">
      {mark === undefined ? null : (
        <BrandMarkIcon
          mark={marks[`${def.name}.${field.name}.${mark.field.name}`]?.[String(mark.value)]}
          label={text(def, mark)}
          fallback={Link01Icon}
        />
      )}
      <Lead part={lead} text={leadText} marked={mark !== undefined} />
      {note === undefined ? null : (
        <span className="shrink-0 text-xs text-text-secondary">{text(def, note)}</span>
      )}
      {detailed
        ? rest.map((part) => (
            <span key={part.field.name} className="truncate text-xs text-text-secondary">
              {text(def, part)}
            </span>
          ))
        : null}
      {copyable ? (
        <CopyButton
          value={leadText}
          label={t(($) => $.cells.copy, { value: leadText })}
          copiedLabel={t(($) => $.cells.copied)}
          className="opacity-0 transition-opacity group-hover/item:opacity-100 group-focus-within/item:opacity-100"
        />
      ) : null}
    </span>
  );
}

export function useListSummaries(
  field: FieldDef,
  value: unknown,
): readonly { readonly key: number; readonly summary: ItemSummary }[] {
  return listItems(value).flatMap((item, key) => {
    const summary = itemSummary(field, item);
    return summary === undefined ? [] : [{ key, summary }];
  });
}

const ENTRY = '[data-slot="list-entry"]';

function isFlagList(field: FieldDef): boolean {
  return field.items?.type === "enum" || (field.derive !== undefined && "flags" in field.derive);
}

export function ListCell({
  def,
  field,
  value,
}: {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly value: unknown;
}): ReactElement {
  const { fields } = useSettings();
  const fill = useTemplate();
  const text = usePartText();
  const chips = chipList(field, value, fields?.[def.name]?.[field.name], fill, (part) =>
    text(def, part),
  );
  if (chips === undefined) return <SummaryCell def={def} field={field} value={value} />;
  return chips.titles.length === 0 ? (
    <EmptyCell />
  ) : (
    <ItemChipsCell
      def={def}
      field={field}
      titles={chips.titles}
      images={chips.images}
      max={chips.max}
    />
  );
}

function SummaryCell({
  def,
  field,
  value,
}: {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly value: unknown;
}): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const { fields } = useSettings();
  const items = useListSummaries(field, value);
  const limit = fields?.[def.name]?.[field.name]?.limit;
  const fits = limit === undefined && isFlagList(field);
  const [cell, fit] = useFittingItems(
    fits ? items.map(({ key }) => key).join(",") : "",
    items.length,
    ENTRY,
    1,
  );
  if (items.length === 0) return <EmptyCell />;
  const shown = fits ? items : items.slice(0, Math.max(1, limit ?? 1));
  const visible = fits ? Math.min(fit, shown.length) : shown.length;
  const others = items.length - visible;
  const mono = CODE_FORMATS.has(field.items?.format ?? field.format ?? "");
  return (
    <span
      ref={cell}
      data-slot="list-cell"
      className={cn("relative flex min-w-0 items-center gap-1.5", mono && "font-mono text-xs")}
    >
      <span className="flex min-w-0 items-center">
        {shown.map(({ key, summary }, index) => (
          <span
            key={key}
            data-slot="list-entry"
            className={cn(
              "flex min-w-0 items-center",
              index > 0 && "shrink-2",
              index >= visible && "invisible absolute",
            )}
          >
            {index === 0 ? null : <span className="shrink-0 pe-1">,</span>}
            <ListItem def={def} field={field} summary={summary} />
          </span>
        ))}
      </span>
      {others === 0 ? null : (
        <HoverCard>
          <HoverCardTrigger
            delay={200}
            render={<span data-slot="more-items" className="shrink-0 rounded-sm" />}
          >
            <CountBadge value={others} prefix="+" />
          </HoverCardTrigger>
          <HoverCardContent align="start" className="w-72 p-1.5">
            <p className="px-1.5 pb-1 text-xs font-medium text-text-secondary">
              {t(($) => $.lists.all, { field: label.field(def, field) })}
            </p>
            <ul className={cn("flex flex-col", mono && "font-mono text-xs")}>
              {items.map(({ key, summary }) => (
                <li
                  key={key}
                  className="flex h-8 items-center rounded-sm px-1.5 transition-colors duration-instant hover:bg-fill-subtle"
                >
                  <ListItem def={def} field={field} summary={summary} detailed />
                </li>
              ))}
            </ul>
          </HoverCardContent>
        </HoverCard>
      )}
    </span>
  );
}

export function ObjectCell({
  def,
  field,
  value,
}: {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly value: unknown;
}): ReactElement {
  const text = usePartText();
  const summary = itemSummary({ ...field, items: { ...field, type: "object" } }, value);
  if (summary === undefined) return <EmptyCell />;
  const parts = [
    summary.lead,
    ...(summary.note === undefined ? [] : [summary.note]),
    ...summary.rest,
  ];
  return (
    <span className="block truncate text-text">
      {parts.map((part) => text(def, part)).join(" · ")}
    </span>
  );
}
