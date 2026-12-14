import { Alert02Icon, AlertCircleIcon, CheckmarkCircle02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { compareRows, fillTemplate } from "@admigo/core";
import type { TemplateOptions } from "@admigo/core";
import { cn } from "cn";
import { useMemo } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "@/shared/i18n";
import { exactAmount } from "@/shared/lib";
import { BlockLink, ItemList, useValueFormat } from "@/shared/ui/blocks";
import type { ItemListItem, MoneyScale } from "@/shared/ui/blocks";
import { CountBadge } from "@/shared/ui/data";
import { EmptyState } from "@/shared/ui/states";

type Row = Readonly<Record<string, unknown>>;
type TemplateFormat = NonNullable<TemplateOptions["format"]>;

export type QueueText = string | ((item: Row) => string);

export interface QueueKind {
  readonly title: QueueText;
  readonly detail?: QueueText;
  readonly tone?: "critical" | "warning";
  readonly href?: string | ((item: Row) => string | undefined);
  readonly sort?: { readonly field: string; readonly dir: "asc" | "desc" };
}

export interface QueueOverflow {
  readonly counts: Readonly<Record<string, number | null | undefined>> | null | undefined;
  readonly lines: Readonly<Record<string, { readonly text: string; readonly href?: string }>>;
}

export interface AlertQueuesProps {
  readonly label: string;
  readonly items: readonly Row[] | null | undefined;
  readonly kinds: Readonly<Record<string, QueueKind>>;
  readonly kindField?: string;
  readonly overflow?: QueueOverflow;
  readonly empty?: string | { readonly title: string; readonly description?: string };
  readonly currency?: string;
  readonly scale?: MoneyScale;
  readonly exponent?: number;
  readonly className?: string;
}

const TIME = /T\d/u;
const ICONS = { critical: AlertCircleIcon, warning: Alert02Icon } as const;
const ICON_TONES = {
  critical: "text-destructive-foreground",
  warning: "text-warning-foreground",
} as const;

function useAlertFormat(
  currency: string | undefined,
  scale: MoneyScale | undefined,
  exponent: number | undefined,
): TemplateFormat {
  const formats = useFormat();
  const money = useValueFormat("money", currency, scale, exponent);
  return ({ value, style }) => {
    const amount = typeof value === "string" || typeof value === "number" ? value : undefined;
    if (amount === undefined) return undefined;
    switch (style) {
      case "money":
        return exactAmount(amount) === undefined ? undefined : money(amount);
      case "number":
        return formats.number(Number(amount));
      case "percent":
        return formats.percent(Number(amount));
      case "duration":
        return formats.duration(Number(amount), { precise: true, spaced: true });
      case "date":
        return typeof amount === "string" && TIME.test(amount)
          ? formats.dateTime(amount)
          : formats.date(amount);
      default:
        return undefined;
    }
  };
}

interface Placed {
  readonly item: Row;
  readonly kind: string;
  readonly rank: number;
  readonly index: number;
}

function arrange(
  items: readonly Row[],
  kinds: Readonly<Record<string, QueueKind>>,
  field: string,
): readonly Placed[] {
  const names = Object.keys(kinds);
  return items
    .flatMap((item, index) => {
      const kind = item[field];
      const rank = typeof kind === "string" ? names.indexOf(kind) : -1;
      return typeof kind === "string" && rank >= 0 ? [{ item, kind, rank, index }] : [];
    })
    .toSorted((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      const sort = kinds[a.kind]?.sort;
      const order = sort === undefined ? 0 : compareRows([sort])(a.item, b.item);
      return order === 0 ? a.index - b.index : order;
    });
}

export function AlertQueues({
  label,
  items,
  kinds,
  kindField = "kind",
  overflow,
  empty,
  currency,
  scale,
  exponent,
  className,
}: AlertQueuesProps): ReactElement {
  const { t } = useTranslation();
  const formats = useFormat();
  const format = useAlertFormat(currency, scale, exponent);
  const placed = useMemo(
    () => (items === undefined || items === null ? undefined : arrange(items, kinds, kindField)),
    [items, kinds, kindField],
  );
  const text = (source: QueueText | undefined, item: Row): string | undefined =>
    source === undefined
      ? undefined
      : typeof source === "function"
        ? source(item)
        : fillTemplate(source, item, { format, partial: true });
  const target = (kind: QueueKind, item: Row): string | undefined =>
    kind.href === undefined
      ? undefined
      : typeof kind.href === "function"
        ? kind.href(item)
        : fillTemplate(kind.href, item, { encode: encodeURIComponent });
  const rows = placed?.map(({ item, kind: name, index }): ItemListItem => {
    const kind = kinds[name] ?? { title: name };
    const tone = kind.tone ?? "warning";
    const href = target(kind, item);
    const detail = text(kind.detail, item);
    return {
      id: `${name}-${String(index)}`,
      media: (
        <HugeiconsIcon
          icon={ICONS[tone]}
          strokeWidth={1.5}
          aria-hidden
          data-slot="queues-tone"
          data-tone={tone}
          className={cn("mt-0.5 size-4", ICON_TONES[tone])}
        />
      ),
      title: (
        <>
          <span className="sr-only">
            {tone === "critical"
              ? t(($) => $.dashboard.alert.critical)
              : t(($) => $.dashboard.alert.warning)}
          </span>
          {text(kind.title, item)}
        </>
      ),
      ...(href === undefined ? {} : { href }),
      ...(detail === undefined || detail === "" ? {} : { description: detail }),
    };
  });
  const more = Object.entries(overflow?.lines ?? {}).flatMap(([key, line]) => {
    const count = overflow?.counts?.[key];
    return typeof count === "number" && count > 0
      ? [
          {
            key,
            href: line.href,
            text: fillTemplate(line.text, { count: formats.number(count) }) ?? line.text,
          },
        ]
      : [];
  });
  const calm =
    typeof empty === "object" ? empty : { title: empty ?? t(($) => $.dashboard.allClear) };
  return (
    <div data-slot="attention" className={cn("flex min-w-0 flex-col gap-2", className)}>
      <span className="flex items-center gap-2">
        <span className="text-xs font-medium text-text-secondary trim-cap">{label}</span>
        {rows === undefined || rows.length === 0 ? null : (
          <CountBadge value={rows.length} slot="queues-count" />
        )}
      </span>
      {rows !== undefined && rows.length === 0 && more.length === 0 ? (
        <EmptyState
          title={calm.title}
          {...(calm.description === undefined ? {} : { description: calm.description })}
          tone="success"
          icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} strokeWidth={1.5} />}
        />
      ) : (
        <ItemList label={label} items={rows} empty={<></>} />
      )}
      {more.length === 0 ? null : (
        <ul data-slot="queues-overflow" className="flex flex-col gap-1 text-sm text-text-secondary">
          {more.map((line) => (
            <li key={line.key}>
              {line.href === undefined ? (
                line.text
              ) : (
                <BlockLink
                  href={line.href}
                  className="rounded-sm text-text underline underline-offset-4 outline-none transition-colors duration-instant hover:text-text-strong focus-visible:focus-ring"
                >
                  {line.text}
                </BlockLink>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
