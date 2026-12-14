import type { AdminResource } from "@admigo/core";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link, useMatchRoute } from "@tanstack/react-router";
import { cn } from "cn";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { ROUTE_PATHS, useHomeLink } from "@/shared/config";
import { resourceViews } from "../model/nav";
import type { NavHub } from "../model/nav-groups";
import { EXACT, ICON, LeafIcon, LeafLink, ROW, ViewRow, useViewCurrent } from "./nav-rows";
import { useCollapsed, useNavSpot } from "../model/nav-sections";
import { RAIL_BUTTON, RailHint } from "./nav-rail";
import { HubBadge } from "./nav-badges";

function HubIcon({ hub, className }: { readonly hub: NavHub; readonly className: string }) {
  const [first] = hub.leaves;
  if (hub.icon !== undefined)
    return (
      <span className={cn(className, "flex items-center justify-center [&>svg]:size-4")}>
        {hub.icon}
      </span>
    );
  return first === undefined ? null : <LeafIcon leaf={first} className={className} />;
}

export function HubRow({
  hub,
  rail,
  resources,
}: {
  readonly hub: NavHub;
  readonly rail: boolean;
  readonly resources: readonly AdminResource[];
}): ReactElement | null {
  const { t } = useTranslation();
  const spot = useNavSpot();
  const viewCurrent = useViewCurrent();
  const { collapsed, toggle } = useCollapsed();
  const [first] = hub.leaves;
  if (first === undefined) return null;
  const here = spot?.hub?.id === hub.id;
  const views = hub.views
    ? hub.leaves.flatMap((leaf) =>
        leaf.kind === "resource" && leaf.views !== false
          ? resources.filter((resource) => resource.def === leaf.def).flatMap(resourceViews)
          : [],
      )
    : [];
  const current = here && !views.some(viewCurrent) ? "page" : undefined;
  const expanded = !collapsed.includes(hub.id);
  if (rail)
    return (
      <li>
        <RailHint label={hub.label}>
          <LeafLink
            leaf={first}
            data-slot="nav-hub"
            aria-label={hub.label}
            aria-current={current}
            data-here={here}
            className={RAIL_BUTTON}
          >
            <HubIcon hub={hub} className={ICON} />
            <HubBadge hub={hub} rail />
          </LeafLink>
        </RailHint>
      </li>
    );
  return (
    <li>
      <div className="relative">
        <LeafLink
          leaf={first}
          data-slot="nav-hub"
          aria-current={current}
          className={cn(ROW, here && "text-text-strong", views.length > 0 && "pe-8")}
        >
          <HubIcon hub={hub} className={ICON} />
          <span className="truncate">{hub.label}</span>
          <HubBadge hub={hub} />
        </LeafLink>
        {views.length === 0 ? null : (
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={t(($) => (expanded ? $.shell.hideViews : $.shell.showViews), {
              resource: hub.label,
            })}
            onClick={() => toggle(hub.id)}
            className="absolute inset-y-0 end-0 flex w-7 items-center justify-center rounded-md text-icon opacity-0 outline-none transition-[opacity,color] duration-instant group-hover/nav:opacity-100 hover:text-text-strong focus-visible:opacity-100 focus-visible:focus-inset"
          >
            <HugeiconsIcon
              data-slot="chevron"
              icon={ArrowRight01Icon}
              strokeWidth={1.5}
              className={cn(
                "size-3 transition-transform duration-fast rtl:-scale-x-100",
                expanded && "rotate-90",
              )}
            />
          </button>
        )}
      </div>
      {expanded && views.length > 0 ? (
        <ul className="ms-4 mt-0.5 flex flex-col gap-0.5 border-s border-border ps-1">
          {views.map((item) => (
            <ViewRow key={item.key} item={item} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function HomeRow({ rail }: { readonly rail: boolean }): ReactElement {
  const home = useHomeLink();
  const matchRoute = useMatchRoute();
  const current = matchRoute({ to: ROUTE_PATHS.home }) !== false;
  const name = home.label;
  if (rail) {
    return (
      <li>
        <RailHint label={name}>
          <Link
            to={ROUTE_PATHS.home}
            aria-label={name}
            aria-current={current ? "page" : undefined}
            activeOptions={EXACT}
            className={RAIL_BUTTON}
          >
            {home.icon(ICON)}
          </Link>
        </RailHint>
      </li>
    );
  }
  return (
    <li>
      <Link
        to={ROUTE_PATHS.home}
        aria-current={current ? "page" : undefined}
        activeOptions={EXACT}
        className={ROW}
      >
        {home.icon(ICON)}
        <span className="truncate">{name}</span>
      </Link>
    </li>
  );
}
