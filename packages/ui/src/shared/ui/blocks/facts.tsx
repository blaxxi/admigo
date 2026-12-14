import { isRecord } from "@admigo/core/primitives";
import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";

export interface FactItem {
  readonly label: string;
  readonly value: ReactNode;
  readonly hint?: ReactNode;
  readonly aside?: ReactNode;
}

export interface FactsProps {
  readonly items?: readonly FactItem[];
  readonly value?: Readonly<Record<string, unknown>> | null;
  readonly label?: string;
  readonly title?: string;
  readonly layout?: "rows" | "stacked";
  readonly className?: string;
}

type Entry = readonly [string, string | undefined];

function scalar(value: unknown): string | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

function entries(value: unknown, path: string): readonly Entry[] {
  if (Array.isArray(value)) {
    const items: readonly unknown[] = value;
    if (items.every((item) => item === null || item === undefined)) return [[path, undefined]];
    if (items.every((item) => typeof item !== "object" || item === null))
      return [[path, items.map((item) => scalar(item) ?? "").join(", ")]];
    return items.flatMap((item, index) => entries(item, `${path}[${String(index)}]`));
  }
  if (isRecord(value)) {
    const keys = Object.keys(value);
    if (keys.length === 0) return [[path, undefined]];
    return keys.flatMap((key) => entries(value[key], path === "" ? key : `${path}.${key}`));
  }
  return [[path, scalar(value)]];
}

export function Facts({
  items = [],
  value,
  label,
  title,
  layout = "rows",
  className,
}: FactsProps): ReactElement {
  const { t } = useTranslation();
  const flat: readonly FactItem[] = isRecord(value)
    ? Object.keys(value).flatMap((key) =>
        entries(value[key], key).map(([path, text]) => ({
          label: path,
          value: text ?? t(($) => $.blocks.none),
        })),
      )
    : [];
  const list = (
    <FactList
      items={[...flat, ...items]}
      label={label ?? title}
      layout={layout}
      className={className}
    />
  );
  if (title === undefined) return list;
  return (
    <section data-slot="facts-section" className="flex min-w-0 flex-col gap-3">
      <h2 className="flex min-h-7 items-center truncate text-base font-semibold text-text-strong">
        {title}
      </h2>
      {list}
    </section>
  );
}

function FactList({
  items,
  label,
  layout,
  className,
}: {
  readonly items: readonly FactItem[];
  readonly label: string | undefined;
  readonly layout: "rows" | "stacked";
  readonly className: string | undefined;
}): ReactElement {
  return (
    <dl
      role="list"
      aria-label={label}
      data-slot="facts"
      data-layout={layout}
      className={cn(
        "grid min-w-0 gap-x-4 text-sm",
        layout === "rows"
          ? "grid-cols-[minmax(0,max-content)_minmax(0,1fr)] gap-y-2"
          : "grid-cols-1 gap-y-0.5 [&>[role=listitem]:not(:first-child)>dt]:mt-2",
        className,
      )}
    >
      {items.map((item, index) => (
        <div key={`${item.label}:${String(index)}`} role="listitem" className="contents">
          <dt className={cn("min-w-0 text-text-secondary", layout === "stacked" && "text-xs")}>
            {item.label}
          </dt>
          <dd
            className={cn(
              "flex min-w-0 gap-0.5 text-text-strong",
              item.aside === undefined
                ? "flex-col items-start"
                : "items-baseline justify-between gap-3",
            )}
          >
            {item.aside === undefined ? (
              <FactValue item={item} />
            ) : (
              <>
                <span className="flex min-w-0 flex-col items-start gap-0.5">
                  <FactValue item={item} />
                </span>
                <span
                  data-slot="fact-aside"
                  className="shrink-0 text-xs text-text-secondary tabular-nums"
                >
                  {item.aside}
                </span>
              </>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function FactValue({ item }: { readonly item: FactItem }): ReactElement {
  const { t } = useTranslation();
  return (
    <>
      {item.value === null || item.value === undefined || item.value === "" ? (
        <span className="text-text-secondary">{t(($) => $.blocks.unknown)}</span>
      ) : (
        item.value
      )}
      {item.hint === undefined ? null : (
        <span className="text-xs text-text-tertiary">{item.hint}</span>
      )}
    </>
  );
}
