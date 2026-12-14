import { Link, useMatchRoute } from "@tanstack/react-router";
import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ResourceIcon } from "@/entities/resource";
import { ROUTE_PATHS, useHomeLink } from "@/shared/config";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
} from "@/shared/ui/shadcn";
import type { NavEntry, NavGroup, NavLeaf, NavSpot } from "../model/nav-groups";
import { AccountMenu } from "./account-menu";
import { HeaderTools } from "./header";
import { LeafLink } from "./nav-rows";
import { leafKey } from "./nav-badges";
import { useLeafLabel, useNavigationSections, useNavSpot } from "../model/nav-sections";
import { AdmigoBadge, MobileNavigation, WorkspaceSwitcher } from "./sidebar";

const ITEM =
  "flex h-(--control-h) shrink-0 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-text-secondary outline-none transition-colors duration-instant hover:bg-fill-subtle hover:text-text-strong focus-visible:focus-inset aria-[current=page]:bg-fill aria-[current=page]:text-text-strong data-[active=true]:bg-fill data-[active=true]:text-text-strong data-popup-open:bg-fill-subtle";
const EXACT = { exact: true, includeSearch: false } as const;

function entryKey(entry: NavEntry): string {
  if (entry.kind === "hub") return entry.id;
  return entry.kind === "page" ? entry.page.path : entry.def.name;
}

function entryHere(entry: NavEntry, spot: NavSpot | undefined): boolean {
  if (spot === undefined) return false;
  if (entry.kind === "hub") return spot.hub?.id === entry.id;
  return spot.hub === undefined && leafKey(spot.leaf) === leafKey(entry);
}

function EntryLabel({ entry }: { readonly entry: NavEntry }): ReactElement {
  const leafLabel = useLeafLabel();
  return <span className="truncate">{entry.kind === "hub" ? entry.label : leafLabel(entry)}</span>;
}

function entryLeaf(entry: NavEntry): NavLeaf | undefined {
  return entry.kind === "hub" ? entry.leaves[0] : entry;
}

function GroupMenu({ group, name }: { readonly group: NavGroup; readonly name: string }) {
  const spot = useNavSpot();
  const active = group.entries.some((entry) => entryHere(entry, spot));
  return (
    <NavigationMenuItem>
      <NavigationMenuTrigger
        data-slot="nav-menu"
        data-active={active}
        className="data-[active=true]:bg-fill data-[active=true]:text-text-strong"
      >
        {name}
      </NavigationMenuTrigger>
      <NavigationMenuContent>
        <ul className="flex w-56 flex-col gap-0.5">
          {group.entries.map((entry) => {
            const leaf = entryLeaf(entry);
            if (leaf === undefined) return null;
            return (
              <li key={entryKey(entry)}>
                <NavigationMenuLink
                  render={
                    <LeafLink
                      leaf={leaf}
                      {...(leaf.kind === "page" ? { "data-slot": "nav-page" } : {})}
                      aria-current={entryHere(entry, spot) ? "page" : undefined}
                    />
                  }
                >
                  {leaf.kind === "resource" ? (
                    <ResourceIcon def={leaf.def} className="size-4 text-icon" />
                  ) : null}
                  <EntryLabel entry={entry} />
                </NavigationMenuLink>
              </li>
            );
          })}
        </ul>
      </NavigationMenuContent>
    </NavigationMenuItem>
  );
}

function Single({ entry }: { readonly entry: NavEntry }): ReactElement | null {
  const spot = useNavSpot();
  const leaf = entryLeaf(entry);
  if (leaf === undefined) return null;
  return (
    <NavigationMenuItem>
      <LeafLink
        leaf={leaf}
        aria-current={entryHere(entry, spot) ? "page" : undefined}
        className={ITEM}
      >
        <EntryLabel entry={entry} />
      </LeafLink>
    </NavigationMenuItem>
  );
}

export function NavMenus(): ReactElement {
  const { t } = useTranslation();
  const { groups, pages } = useNavigationSections();
  const home = useHomeLink();
  const matchRoute = useMatchRoute();
  const name = (group: NavGroup) =>
    group.concept === undefined
      ? (group.label ?? "")
      : t(($) => $.shell.groups[group.concept ?? "records"]);
  return (
    <NavigationMenu aria-label={t(($) => $.shell.navigation)} className="min-w-0">
      <NavigationMenuList className="gap-0.5">
        <NavigationMenuItem>
          <Link
            to={ROUTE_PATHS.home}
            activeOptions={EXACT}
            aria-current={matchRoute({ to: ROUTE_PATHS.home }) === false ? undefined : "page"}
            className={ITEM}
          >
            {home.label}
          </Link>
        </NavigationMenuItem>
        {pages.map((page) => (
          <NavigationMenuItem key={page.path}>
            <Link
              to={page.path}
              data-slot="nav-page"
              aria-current={matchRoute({ to: page.path }) === false ? undefined : "page"}
              className={ITEM}
            >
              {page.label}
            </Link>
          </NavigationMenuItem>
        ))}
        {groups.map((group) => {
          const [only, ...more] = group.entries;
          return only !== undefined && more.length === 0 && only.kind !== "page" ? (
            <Single key={group.id} entry={only} />
          ) : (
            <GroupMenu key={group.id} group={group} name={name(group)} />
          );
        })}
      </NavigationMenuList>
    </NavigationMenu>
  );
}

export interface TopBarProps {
  readonly start?: ReactNode;
  readonly children?: ReactNode;
  readonly end?: ReactNode;
  readonly className?: string;
}

export function TopBar({ start, children, end, className }: TopBarProps): ReactElement {
  return (
    <>
      <header
        data-chrome
        data-slot="top-bar"
        className={cn(
          "flex h-12 min-w-0 items-center gap-2 border-b-(length:--admigo-chrome-edge) border-chrome-border px-3 [grid-area:top]",
          className,
        )}
      >
        <div className="flex min-w-0 shrink-0 items-center [&>div]:px-0">
          {start ?? <WorkspaceSwitcher compact={false} />}
        </div>
        <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-border max-lg:hidden" />
        <div className="min-w-0 flex-1 max-lg:hidden">{children ?? <NavMenus />}</div>
        <div className="ms-auto flex shrink-0 items-center gap-1">
          {end ?? (
            <>
              <HeaderTools />
              <AccountMenu compact side="bottom" />
              <AdmigoBadge compact side="bottom" />
            </>
          )}
        </div>
      </header>
      <MobileNavigation />
    </>
  );
}
