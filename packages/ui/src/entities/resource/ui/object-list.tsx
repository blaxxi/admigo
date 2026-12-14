import type { FieldDef } from "@admigo/core";
import { cn } from "cn";
import { useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Disclosure } from "@/shared/ui/blocks";
import { QUIET_CHIP } from "@/shared/ui/data";
import { Button, Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/shadcn";
import { useLinkTarget } from "../model/link-target";
import type { FieldLink, LinkTarget } from "../model/link-target";
import { itemFace, useItemFill } from "../model/object-items";
import type { ItemFace } from "../model/object-items";
import type { ObjectListItem, ObjectListVariant } from "@/shared/config";
import { FallbackImage } from "@/shared/ui/media";
import { LinkAnchor } from "./link-anchor";

type Row = Readonly<Record<string, unknown>>;

export interface ObjectListProps {
  readonly items: readonly Row[];
  readonly item: ObjectListItem;
  readonly fields?: readonly FieldDef[];
  readonly as?: ObjectListVariant;
  readonly limit?: number;
  readonly label?: string;
  readonly empty?: ReactNode;
  readonly className?: string;
}

interface Entry {
  readonly key: number;
  readonly face: ItemFace;
  readonly target: LinkTarget | undefined;
  readonly links: readonly { readonly label: string; readonly target: LinkTarget }[];
}

const LINK =
  "inline-flex min-w-0 items-center gap-1 rounded-sm underline-offset-4 outline-none transition-colors duration-instant hover:text-text-strong hover:underline focus-visible:focus-ring";

function useEntries(
  items: readonly Row[],
  spec: ObjectListItem,
  fields: readonly FieldDef[] | undefined,
): readonly Entry[] {
  const resolve = useLinkTarget();
  const fill = useItemFill(fields);
  const own: FieldLink | undefined =
    typeof spec.link === "string" ? { href: spec.link } : spec.link;
  return items.map((item, key) => ({
    key,
    face: itemFace(spec, item, key, fill),
    target: own === undefined ? undefined : resolve(own, item),
    links: (spec.links ?? []).flatMap((link) => {
      const target = resolve(link, item);
      return target === undefined || link.label === undefined
        ? []
        : [{ label: link.label, target }];
    }),
  }));
}

function Title({ entry, className }: { readonly entry: Entry; readonly className?: string }) {
  const text = entry.face.title ?? entry.face.marker;
  return entry.target === undefined ? (
    <span data-slot="object-title" className={cn("min-w-0 break-words", className)}>
      {text}
    </span>
  ) : (
    <LinkAnchor target={entry.target} slot="object-title" className={cn(LINK, className)}>
      <span className="min-w-0 break-words">{text}</span>
    </LinkAnchor>
  );
}

function Links({ entry }: { readonly entry: Entry }): ReactElement | null {
  if (entry.links.length === 0) return null;
  return (
    <div data-slot="object-links" className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
      {entry.links.map((link) => (
        <LinkAnchor key={link.label} target={link.target} className={cn(LINK, "underline")}>
          {link.label}
        </LinkAnchor>
      ))}
    </div>
  );
}

function Body({ entry }: { readonly entry: Entry }): ReactElement {
  const { quote, meta } = entry.face;
  return (
    <>
      {quote === undefined ? null : (
        <blockquote
          data-slot="object-quote"
          className="border-s-2 border-border ps-2.5 text-xs/relaxed whitespace-pre-line text-text-secondary"
        >
          {quote}
        </blockquote>
      )}
      {meta === undefined ? null : (
        <p data-slot="object-meta" className="text-xs text-text-secondary">
          {meta}
        </p>
      )}
      <Links entry={entry} />
    </>
  );
}

function Secondary({ text }: { readonly text: string | undefined }): ReactElement | null {
  return text === undefined ? null : (
    <span data-slot="object-secondary" className="text-xs text-text-secondary tabular-nums">
      {text}
    </span>
  );
}

function Chips({
  entries,
  hidden,
  label,
}: {
  readonly entries: readonly Entry[];
  readonly hidden: readonly Entry[];
  readonly label: string | undefined;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <ul aria-label={label} data-slot="object-list" className="flex flex-wrap items-center gap-1.5">
      {entries.map((entry) => (
        <li key={entry.key} className={QUIET_CHIP}>
          <Title entry={entry} className="truncate" />
        </li>
      ))}
      {hidden.length === 0 ? null : (
        <li className="flex">
          <Tooltip>
            <TooltipTrigger
              render={
                <span
                  tabIndex={0}
                  data-slot="object-more"
                  className="rounded-sm text-xs font-medium text-text-secondary outline-none focus-visible:focus-ring"
                />
              }
            >
              {t(($) => $.lists.more, { count: hidden.length })}
            </TooltipTrigger>
            <TooltipContent className="max-w-80">
              {hidden.map((entry) => entry.face.title ?? entry.face.marker).join(", ")}
            </TooltipContent>
          </Tooltip>
        </li>
      )}
    </ul>
  );
}

function Card({ entry }: { readonly entry: Entry }): ReactElement {
  const { image, secondary } = entry.face;
  return (
    <li
      data-slot="object-card"
      className="flex min-w-0 items-start gap-3 rounded-lg border border-border p-3"
    >
      {image === undefined ? null : (
        <FallbackImage
          src={image}
          alt=""
          loading="lazy"
          className="size-12 shrink-0 rounded-md bg-fill-subtle object-contain"
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
        <Title entry={entry} className="font-medium text-text-strong" />
        <Secondary text={secondary} />
        <Body entry={entry} />
      </div>
    </li>
  );
}

function Numbered({ entry }: { readonly entry: Entry }): ReactElement {
  return (
    <li data-slot="object-item" className="flex gap-3 py-2.5 first:pt-0 last:pb-0">
      <span
        data-slot="object-marker"
        className="flex size-5 shrink-0 items-center justify-center rounded-sm bg-fill font-mono text-2xs text-text-secondary tabular-nums"
      >
        {entry.face.marker}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <Title entry={entry} className="font-medium text-text-strong" />
          <Secondary text={entry.face.secondary} />
        </p>
        <Body entry={entry} />
      </div>
    </li>
  );
}

function Folded({ entry }: { readonly entry: Entry }): ReactElement {
  return (
    <li data-slot="object-item" className="border-b border-border-subtle py-1 last:border-b-0">
      <Disclosure
        title={entry.face.title ?? entry.face.marker}
        actions={<Secondary text={entry.face.secondary} />}
      >
        <div className="flex flex-col gap-2 ps-6 pb-2 text-sm">
          <Body entry={entry} />
        </div>
      </Disclosure>
    </li>
  );
}

export function ObjectList({
  items,
  item,
  fields,
  as = "numbered",
  limit,
  label,
  empty,
  className,
}: ObjectListProps): ReactElement | null {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const entries = useEntries(items, item, fields);
  if (entries.length === 0)
    return empty === undefined ? null : (
      <p data-slot="object-list-empty" className={cn("text-sm text-text-secondary", className)}>
        {empty}
      </p>
    );
  const cut = limit !== undefined && !all && entries.length > limit;
  const shown = cut ? entries.slice(0, limit) : entries;
  if (as === "chips")
    return (
      <div className={className}>
        <Chips entries={shown} hidden={cut ? entries.slice(limit) : []} label={label} />
      </div>
    );
  const Part = as === "cards" ? Card : as === "disclosure" ? Folded : Numbered;
  const List = as === "numbered" ? "ol" : "ul";
  return (
    <div data-slot="object-list-root" className={cn("flex flex-col gap-2", className)}>
      <List
        aria-label={label}
        data-slot="object-list"
        data-variant={as}
        className={cn(
          as === "cards"
            ? "grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-2"
            : "flex flex-col",
          as === "numbered" && "divide-y divide-border-subtle",
        )}
      >
        {shown.map((entry) => (
          <Part key={entry.key} entry={entry} />
        ))}
      </List>
      {cut ? (
        <Button variant="link" size="sm" className="self-start" onClick={() => setAll(true)}>
          {t(($) => $.record.showAll, { count: entries.length })}
        </Button>
      ) : null}
    </div>
  );
}
