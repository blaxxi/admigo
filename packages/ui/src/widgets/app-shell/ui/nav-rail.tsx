import type { AdminResource } from "@admigo/core";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import type { ReactElement } from "react";
import { BESIDE } from "./rail-tip";
import { ResourceIcon } from "@/entities/resource";
import { ROUTE_PATHS } from "@/shared/config";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/shadcn";
import type { NavKeys, NavView } from "../model/nav";
import { EXACT, HINT_DELAY_MS, Hint, ICON, ROW, ViewLink } from "./nav-rows";
import { Count, NavBadge, useCount } from "./nav-badges";

export const RAIL_BUTTON =
  "group/row relative flex size-8 items-center justify-center rounded-md outline-none transition-colors duration-instant hover:bg-fill-subtle focus-visible:focus-inset aria-[current=page]:hover:bg-transparent data-[here=true]:hover:bg-transparent";

const RAIL_SIDE_OFFSET = 8;

export function RailHint({
  label,
  keys,
  children,
}: {
  readonly label: string;
  readonly keys?: NavKeys;
  readonly children: ReactElement;
}): ReactElement {
  return (
    <Tooltip>
      <TooltipTrigger delay={HINT_DELAY_MS} render={children} />
      <TooltipContent {...BESIDE} sideOffset={RAIL_SIDE_OFFSET}>
        <Hint label={label} keys={keys} />
      </TooltipContent>
    </Tooltip>
  );
}

function RailView({ item }: { readonly item: NavView }): ReactElement {
  const count = useCount(item.resource, item.view);
  return (
    <ViewLink item={item} className={ROW}>
      <span className="truncate">{item.view.name}</span>
      <Count value={count} />
    </ViewLink>
  );
}

export function RailResource({
  resource,
  label,
  current,
  here,
  views,
}: {
  readonly resource: AdminResource;
  readonly label: string;
  readonly current: boolean;
  readonly here: boolean;
  readonly views: readonly NavView[];
}): ReactElement {
  const link = (
    <Link
      to={ROUTE_PATHS.list}
      params={{ resource: resource.def.name }}
      aria-label={label}
      aria-current={current ? "page" : undefined}
      activeOptions={EXACT}
      data-here={here}
      className={RAIL_BUTTON}
    >
      <ResourceIcon def={resource.def} className={ICON} />
      <NavBadge id={resource.def.name} rail />
    </Link>
  );
  if (views.length === 0) return <RailHint label={label}>{link}</RailHint>;
  return (
    <Popover>
      <PopoverTrigger openOnHover delay={HINT_DELAY_MS} nativeButton={false} render={link} />
      <PopoverContent
        side="right"
        align="start"
        sideOffset={RAIL_SIDE_OFFSET}
        className="w-56 gap-0 p-1"
      >
        <Link
          to={ROUTE_PATHS.list}
          params={{ resource: resource.def.name }}
          aria-current={current ? "page" : undefined}
          activeOptions={EXACT}
          className={cn(ROW, "font-medium text-text-strong")}
        >
          {label}
        </Link>
        {views.map((item) => (
          <RailView key={item.key} item={item} />
        ))}
      </PopoverContent>
    </Popover>
  );
}
