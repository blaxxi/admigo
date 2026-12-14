import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { useId, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { RowTone } from "@/shared/config";
import { Button, Skeleton } from "@/shared/ui/shadcn";
import { EmptyState } from "@/shared/ui/states";
import { BlockLink } from "./block-link";

const LOADING_ROWS = 3;

export interface ItemListItem {
  readonly id?: string | number;
  readonly title: ReactNode;
  readonly href?: string;
  readonly media?: ReactNode;
  readonly meta?: ReactNode;
  readonly description?: ReactNode;
  readonly quote?: ReactNode;
  readonly status?: ReactNode;
  readonly actions?: ReactNode;
  readonly children?: ReactNode;
  readonly details?: ReactNode;
  readonly tone?: RowTone;
}

export interface ItemListProps {
  readonly items: readonly ItemListItem[] | undefined;
  readonly label: string;
  readonly empty?: ReactNode;
  readonly metaPlacement?: "above" | "below";
  readonly detailsLabel?: string;
  readonly className?: string;
}

const FRAME = "flex min-w-0 flex-col divide-y divide-border rounded-lg border border-border";
const TONES =
  "first:rounded-t-[inherit] last:rounded-b-[inherit] data-[tone=accent]:shadow-[inset_2px_0_0_0_var(--primary)] rtl:data-[tone=accent]:shadow-[inset_-2px_0_0_0_var(--primary)] data-[tone=highlight]:bg-fill-subtle data-[tone=positive]:**:data-[slot=item-list-title]:text-success-foreground data-[tone=warning]:**:data-[slot=item-list-title]:text-warning-foreground data-[tone=danger]:**:data-[slot=item-list-title]:text-destructive-foreground data-[tone=muted]:**:data-[slot=item-list-title]:text-text-secondary";

function Meta({ children }: { readonly children: ReactNode }): ReactElement {
  return (
    <span data-slot="item-list-meta" className="min-w-0 truncate text-xs text-text-secondary">
      {children}
    </span>
  );
}

export function ItemList({
  items,
  label,
  empty,
  metaPlacement = "above",
  detailsLabel,
  className,
}: ItemListProps): ReactElement {
  const { t } = useTranslation();
  if (items === undefined) {
    return (
      <ul aria-label={label} aria-busy data-slot="item-list" className={cn(FRAME, className)}>
        {Array.from({ length: LOADING_ROWS }, (_, index) => (
          <li key={index} className="flex flex-col gap-2 p-3">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3 w-3/5" />
          </li>
        ))}
      </ul>
    );
  }
  if (items.length === 0) {
    return typeof empty === "string" || empty === undefined ? (
      <EmptyState title={empty ?? t(($) => $.blocks.empty)} className={className} />
    ) : (
      <>{empty}</>
    );
  }
  return (
    <ul aria-label={label} data-slot="item-list" className={cn(FRAME, className)}>
      {items.map((item, index) => (
        <ItemRow
          key={item.id ?? index}
          item={item}
          metaPlacement={metaPlacement}
          detailsLabel={detailsLabel ?? t(($) => $.blocks.details)}
        />
      ))}
    </ul>
  );
}

function ItemRow({
  item,
  metaPlacement,
  detailsLabel,
}: {
  readonly item: ItemListItem;
  readonly metaPlacement: "above" | "below";
  readonly detailsLabel: string;
}): ReactElement {
  const region = useId();
  const [open, setOpen] = useState(false);
  return (
    <li
      data-slot="item-list-item"
      data-tone={item.tone}
      className={cn("flex min-w-0 gap-3 p-3", TONES)}
    >
      {item.media === undefined ? null : (
        <span data-slot="item-list-media" className="flex shrink-0">
          {item.media}
        </span>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {item.meta === undefined || metaPlacement !== "above" ? null : <Meta>{item.meta}</Meta>}
        <div className="flex min-w-0 items-start justify-between gap-2">
          <span
            data-slot="item-list-title"
            className="min-w-0 text-sm font-medium text-text-strong"
          >
            {item.href === undefined ? (
              item.title
            ) : (
              <BlockLink
                href={item.href}
                className="rounded-sm outline-none hover:underline focus-visible:focus-ring"
              >
                {item.title}
              </BlockLink>
            )}
          </span>
          {item.status === undefined ? null : (
            <span data-slot="item-list-status" className="flex shrink-0">
              {item.status}
            </span>
          )}
          {item.details === undefined ? null : (
            <Button
              variant="ghost"
              size="xs"
              aria-expanded={open}
              aria-controls={region}
              data-slot="item-list-toggle"
              className="-my-0.5 shrink-0 text-text-secondary"
              onClick={() => setOpen((shown) => !shown)}
            >
              {detailsLabel}
              <HugeiconsIcon
                icon={ArrowDown01Icon}
                strokeWidth={1.5}
                className={cn("transition-transform duration-instant", open && "rotate-180")}
              />
            </Button>
          )}
        </div>
        {item.meta === undefined || metaPlacement !== "below" ? null : <Meta>{item.meta}</Meta>}
        {item.description === undefined ? null : (
          <p data-slot="item-list-description" className="line-clamp-2 text-sm text-text-secondary">
            {item.description}
          </p>
        )}
        {item.quote === undefined ? null : (
          <blockquote
            data-slot="item-list-quote"
            className="border-s-2 border-border ps-3 text-sm text-pretty text-text"
          >
            {item.quote}
          </blockquote>
        )}
        {item.children}
        {item.details !== undefined && open ? (
          <div id={region} data-slot="item-list-details" className="pt-1">
            {item.details}
          </div>
        ) : null}
        {item.actions === undefined ? null : (
          <div data-slot="item-list-actions" className="flex flex-wrap items-center gap-2 pt-1">
            {item.actions}
          </div>
        )}
      </div>
    </li>
  );
}
