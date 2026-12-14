import type { FieldDef, ResourceDef } from "@admigo/core";
import { useCallback, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useAdmin } from "@/shared/api";
import { useLabel } from "@/shared/i18n";
import { entityHue, valueIdentityHue } from "@/shared/lib";
import { CountBadge, Tag, TagImage } from "@/shared/ui/data";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/shared/ui/shadcn";
import { CHIPS_SHOWN } from "../../model/chip-list";
import { linkedRefs, linkedTarget } from "../../model/links";
import { recordColor } from "../../model/presentation";
import type { LinkedRef } from "../../model/links";
import { EmptyCell } from "./values";

export interface LinkMark {
  readonly hueKey: string;
  readonly color: string | undefined;
  readonly value?: boolean;
}

export function useLinkMark(def: ResourceDef, field: FieldDef): (ref: LinkedRef) => LinkMark {
  const admin = useAdmin();
  const target = linkedTarget(admin, def, field)?.def;
  const name = target?.name ?? field.name;
  return (ref) => ({
    hueKey: `${name}:${String(ref.id)}`,
    color:
      target === undefined || ref.record === undefined
        ? undefined
        : recordColor(target, ref.record),
  });
}

export function LinkChip({
  mark,
  title,
  action,
  image,
  className = "shrink",
}: {
  readonly mark: LinkMark;
  readonly title: string;
  readonly action?: ReactNode;
  readonly image?: string | undefined;
  readonly className?: string;
}): ReactElement {
  return (
    <Tag
      label={title}
      {...(image === undefined ? {} : { mark: <TagImage src={image} /> })}
      hue={mark.value === true ? valueIdentityHue(mark.hueKey) : entityHue(mark.hueKey)}
      color={mark.color}
      className={className}
      action={action}
    />
  );
}

const GAP_PX = 4;
const MORE_PX = 24;

function naturalWidth(chip: HTMLElement): number {
  const label = chip.querySelector<HTMLElement>(".truncate");
  return chip.offsetWidth + (label === null ? 0 : label.scrollWidth - label.clientWidth);
}

function fittingChips(cell: HTMLElement, total: number, selector: string): number {
  const chips = [...cell.querySelectorAll<HTMLElement>(selector)];
  const room = cell.clientWidth;
  let used = 0;
  let count = 0;
  for (const [index, chip] of chips.entries()) {
    const next = used + (index === 0 ? 0 : GAP_PX) + naturalWidth(chip);
    const more = index + 1 < total ? GAP_PX + MORE_PX : 0;
    if (next + more > room) break;
    used = next;
    count = index + 1;
  }
  return Math.max(1, count);
}

export function useFittingItems(
  key: string,
  total: number,
  selector: string,
  initial: number,
): readonly [(node: HTMLElement | null) => void, number] {
  const [fit, setFit] = useState(initial);
  const ref = useCallback(
    (node: HTMLElement | null) => {
      if (node === null || key === "") return;
      const observer = new ResizeObserver(() => setFit(fittingChips(node, total, selector)));
      observer.observe(node);
      return () => observer.disconnect();
    },
    [key, total, selector],
  );
  return [ref, fit] as const;
}

interface Chip {
  readonly key: string;
  readonly mark: LinkMark;
  readonly title: string;
  readonly image?: string | undefined;
}

function ChipRow({
  chips,
  heading,
  max = CHIPS_SHOWN,
}: {
  readonly chips: readonly Chip[];
  readonly heading: string;
  readonly max?: number;
}): ReactElement {
  if (chips.length === 0) return <EmptyCell />;
  const shown = chips.slice(0, max);
  const others = chips.length - shown.length;
  return (
    <span data-slot="chips-cell" className="flex min-w-0 flex-wrap items-center gap-1 py-1">
      {shown.map((chip) => (
        <LinkChip key={chip.key} mark={chip.mark} title={chip.title} image={chip.image} />
      ))}
      {others === 0 ? null : (
        <HoverCard>
          <HoverCardTrigger
            delay={200}
            render={<span data-slot="more-items" className="shrink-0 rounded-sm" />}
          >
            <CountBadge value={others} prefix="+" />
          </HoverCardTrigger>
          <HoverCardContent align="start" className="w-64 p-2">
            <p className="pb-1.5 text-xs font-medium text-text-secondary">{heading}</p>
            <span className="flex flex-wrap gap-1">
              {chips.map((chip) => (
                <LinkChip key={chip.key} mark={chip.mark} title={chip.title} image={chip.image} />
              ))}
            </span>
          </HoverCardContent>
        </HoverCard>
      )}
    </span>
  );
}

export function ChipsCell({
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
  const mark = useLinkMark(def, field);
  return (
    <ChipRow
      chips={linkedRefs(value).map((ref) => ({
        key: String(ref.id),
        mark: mark(ref),
        title: ref.title,
      }))}
      heading={t(($) => $.lists.all, { field: label.field(def, field) })}
    />
  );
}

export function ItemChipsCell({
  def,
  field,
  titles,
  images,
  max,
}: {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly titles: readonly string[];
  readonly images?: readonly (string | undefined)[];
  readonly max?: number;
}): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  return (
    <ChipRow
      chips={titles.map((title, index) => ({
        key: `${String(index)}:${title}`,
        mark: { hueKey: `${def.name}.${field.name}:${title}`, color: undefined, value: true },
        title,
        image: images?.[index],
      }))}
      heading={t(($) => $.lists.all, { field: label.field(def, field) })}
      {...(max === undefined ? {} : { max })}
    />
  );
}
