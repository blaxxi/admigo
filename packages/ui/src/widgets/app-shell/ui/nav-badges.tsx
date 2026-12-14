import type { AdminResource, SavedView } from "@admigo/core";
import { useQuery } from "@tanstack/react-query";
import { createContext, use, useRef } from "react";
import type { ReactElement } from "react";
import { BESIDE } from "./rail-tip";
import { countQuery } from "@/entities/resource";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/shadcn";
import type { NavBadge as Badge } from "../model/use-nav-badges";
import type { NavHub, NavLeaf } from "../model/nav-groups";
import { CountBadge } from "@/shared/ui/data";
import { HINT_DELAY_MS } from "./nav-rows";

const BADGE_MAX = 99;

const NO_BADGES: ReadonlyMap<string, Badge> = new Map();

export const BadgesContext = createContext<ReadonlyMap<string, Badge>>(NO_BADGES);

export function NavBadge({ id, rail = false }: { readonly id: string; readonly rail?: boolean }) {
  return <BadgeMark badge={use(BadgesContext).get(id)} rail={rail} />;
}

export function leafKey(leaf: NavLeaf): string {
  return leaf.kind === "page" ? leaf.page.path : leaf.def.name;
}

export function hubBadge(hub: NavHub, badges: ReadonlyMap<string, Badge>): Badge | undefined {
  const count = hub.leaves.reduce((sum, leaf) => sum + (badges.get(leafKey(leaf))?.count ?? 0), 0);
  if (count <= 0) return undefined;
  return { count, ...(hub.describe === undefined ? {} : { description: hub.describe(count) }) };
}

export function HubBadge({ hub, rail = false }: { readonly hub: NavHub; readonly rail?: boolean }) {
  return <BadgeMark badge={hubBadge(hub, use(BadgesContext))} rail={rail} />;
}

function BadgeMark({
  badge,
  rail,
}: {
  readonly badge: Badge | undefined;
  readonly rail: boolean;
}): ReactElement | null {
  const trigger = useRef<HTMLSpanElement>(null);
  if (badge === undefined) return null;
  if (rail) {
    return (
      <span data-slot="nav-badge" className="absolute end-1 top-1 size-1.5 rounded-full bg-primary">
        <span className="sr-only">{badge.description ?? String(badge.count)}</span>
      </span>
    );
  }
  const count = <CountBadge value={badge.count} max={BADGE_MAX} />;
  return (
    <span data-slot="nav-badge" className="ms-auto flex">
      {badge.description === undefined ? (
        count
      ) : (
        <Tooltip>
          <TooltipTrigger
            delay={HINT_DELAY_MS}
            render={<span ref={trigger} aria-hidden className="flex" />}
          >
            {count}
          </TooltipTrigger>
          <TooltipContent {...BESIDE} anchor={() => trigger.current?.closest("a") ?? null}>
            {badge.description}
          </TooltipContent>
        </Tooltip>
      )}
      {badge.description === undefined ? null : (
        <span className="sr-only">{badge.description}</span>
      )}
    </span>
  );
}

export function useCount(resource: AdminResource, view: SavedView): number | undefined {
  return useQuery(countQuery(resource, view.query)).data;
}

export function Count({ value }: { readonly value: number | undefined }): ReactElement | null {
  if (value === undefined) return null;
  return <CountBadge value={value} className="ms-auto" />;
}
