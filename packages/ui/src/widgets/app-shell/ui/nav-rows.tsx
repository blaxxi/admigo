import type { AdminResource } from "@admigo/core";
import { ArrowRight01Icon, DashboardSquare01Icon, StarIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link, useMatchRoute } from "@tanstack/react-router";
import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ResourceIcon, searchFor } from "@/entities/resource";
import { ROUTE_PATHS } from "@/shared/config";
import type { PageNav } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import { Kbd, KbdGroup } from "@/shared/ui/shadcn";
import { resourceViews } from "../model/nav";
import type { NavLeaf } from "../model/nav-groups";
import type { NavKeys, NavView } from "../model/nav";
import { useCurrentPlace } from "../model/use-current";
import { useCollapsed, useFavorites } from "../model/nav-sections";
import { Count, NavBadge, useCount } from "./nav-badges";
import { RAIL_BUTTON, RailHint, RailResource } from "./nav-rail";

export const ROW =
  "group/row relative flex h-(--nav-item-h) w-full min-w-0 items-center gap-2 rounded-md px-2 text-sm font-medium text-text-secondary outline-none transition-[background-color,color] duration-fast hover:bg-fill-subtle hover:text-text-strong focus-visible:focus-inset aria-[current=page]:text-chrome-active-text aria-[current=page]:hover:bg-transparent";

export const ICON =
  "size-4 shrink-0 text-icon transition-colors duration-instant group-hover/row:text-text-strong group-aria-[current=page]/row:text-chrome-active-text";

export const EXACT = { exact: true, includeSearch: true } as const;

export const HINT_DELAY_MS = 120;

export function useViewCurrent(): (item: NavView) => boolean {
  const place = useCurrentPlace();
  return (item) => place.resource === item.resource.def.name && place.view === item.view.id;
}

export function ViewLink({
  item,
  className,
  children,
}: {
  readonly item: NavView;
  readonly className: string;
  readonly children: ReactNode;
}): ReactElement {
  const current = useViewCurrent()(item);
  return (
    <Link
      to={ROUTE_PATHS.list}
      params={{ resource: item.resource.def.name }}
      search={searchFor(item.resource, item.view.query)}
      aria-current={current ? "page" : undefined}
      activeOptions={EXACT}
      className={className}
    >
      {children}
    </Link>
  );
}

function PinButton({ item }: { readonly item: NavView }): ReactElement {
  const { t } = useTranslation();
  const { pinned, toggle } = useFavorites();
  const on = pinned.includes(item.key);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={t(($) => (on ? $.shell.unpin : $.shell.pin), { name: item.view.name })}
      onClick={() => toggle(item.key)}
      className={cn(
        "absolute inset-y-0 end-0 flex w-7 items-center justify-center rounded-md text-icon opacity-0 outline-none transition-[opacity,color] duration-instant group-hover/view:opacity-100 hover:text-text-strong focus-visible:opacity-100 focus-visible:focus-inset",
        on && "text-text-secondary",
      )}
    >
      <HugeiconsIcon
        icon={StarIcon}
        strokeWidth={1.5}
        className={cn("size-3.5", on && "fill-current")}
      />
    </button>
  );
}

export function ViewRow({
  item,
  nested = true,
}: {
  readonly item: NavView;
  readonly nested?: boolean;
}): ReactElement {
  const count = useCount(item.resource, item.view);
  return (
    <li className="group/view relative">
      <ViewLink item={item} className={cn(ROW, nested ? "ps-[11px]" : "", "pe-8")}>
        {nested ? null : <ResourceIcon def={item.resource.def} className={ICON} />}
        <span className="truncate">{item.view.name}</span>
        <Count value={count} />
      </ViewLink>
      <PinButton item={item} />
    </li>
  );
}

export function Hint({ label, keys }: { readonly label: string; readonly keys?: NavKeys }) {
  return (
    <>
      <span>{label}</span>
      {keys === undefined ? null : (
        <KbdGroup>
          {keys.map((key) => (
            <Kbd key={key}>{key}</Kbd>
          ))}
        </KbdGroup>
      )}
    </>
  );
}

export function ResourceRow({
  resource,
  keys,
  rail,
  leaf,
}: {
  readonly resource: AdminResource;
  readonly keys: NavKeys | undefined;
  readonly rail: boolean;
  readonly leaf: NavLeaf;
}): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const place = useCurrentPlace();
  const { def } = resource;
  const here = place.resource === def.name;
  const name = leaf.label ?? label.resource(def);
  const views = leaf.kind === "resource" && leaf.views === false ? [] : resourceViews(resource);
  const viewCurrent = useViewCurrent();
  const current = here && place.view === undefined && !views.some(viewCurrent);
  const { collapsed, toggle } = useCollapsed();
  const expanded = !collapsed.includes(def.name);
  if (rail) {
    return (
      <li>
        <RailResource
          resource={resource}
          label={name}
          current={current}
          here={here}
          views={views}
        />
      </li>
    );
  }
  return (
    <li>
      <div className="relative">
        <Link
          to={ROUTE_PATHS.list}
          params={{ resource: def.name }}
          aria-current={current ? "page" : undefined}
          activeOptions={EXACT}
          aria-keyshortcuts={keys?.join(" ")}
          className={cn(ROW, here && "text-text-strong", views.length > 0 && "pe-8")}
        >
          <ResourceIcon def={def} className={ICON} />
          <span className="truncate">{name}</span>
          <NavBadge id={def.name} />
        </Link>
        {views.length === 0 ? null : (
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={t(($) => (expanded ? $.shell.hideViews : $.shell.showViews), {
              resource: label.resourceInline(def),
            })}
            onClick={() => toggle(def.name)}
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

export function PageRow({
  page,
  rail,
  label,
}: {
  readonly page: PageNav;
  readonly rail: boolean;
  readonly label?: string;
}): ReactElement {
  const matchRoute = useMatchRoute();
  const current = matchRoute({ to: page.path }) !== false;
  const name = label ?? page.label ?? page.path;
  const icon =
    page.icon === undefined ? (
      <HugeiconsIcon icon={DashboardSquare01Icon} strokeWidth={1.5} className={ICON} />
    ) : (
      <span className={cn(ICON, "flex items-center justify-center [&>svg]:size-4")}>
        {page.icon}
      </span>
    );
  const link = (
    <Link
      to={page.path}
      data-slot="nav-page"
      aria-label={rail ? name : undefined}
      aria-current={current ? "page" : undefined}
      activeOptions={EXACT}
      className={rail ? RAIL_BUTTON : ROW}
    >
      {icon}
      {rail ? null : <span className="truncate">{name}</span>}
      <NavBadge id={page.path} rail={rail} />
    </Link>
  );
  return <li>{rail ? <RailHint label={name}>{link}</RailHint> : link}</li>;
}

export function LeafIcon({
  leaf,
  className,
}: {
  readonly leaf: NavLeaf;
  readonly className: string;
}) {
  if (leaf.kind === "resource") return <ResourceIcon def={leaf.def} className={className} />;
  if (leaf.page.icon === undefined)
    return <HugeiconsIcon icon={DashboardSquare01Icon} strokeWidth={1.5} className={className} />;
  return (
    <span className={cn(className, "flex items-center justify-center [&>svg]:size-4")}>
      {leaf.page.icon}
    </span>
  );
}

export function LeafLink({
  leaf,
  className,
  children,
  ...rest
}: {
  readonly leaf: NavLeaf;
  readonly className?: string;
  readonly children?: ReactNode;
  readonly "aria-current"?: "page" | undefined;
  readonly "aria-label"?: string;
  readonly "data-here"?: boolean;
  readonly "data-slot"?: string;
}): ReactElement {
  if (leaf.kind === "page")
    return (
      <Link to={leaf.page.path} activeOptions={EXACT} className={className} {...rest}>
        {children}
      </Link>
    );
  return (
    <Link
      to={ROUTE_PATHS.list}
      params={{ resource: leaf.def.name }}
      activeOptions={EXACT}
      className={className}
      {...rest}
    >
      {children}
    </Link>
  );
}
