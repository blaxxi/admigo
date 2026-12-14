import type { AdminResource } from "@admigo/core";
import {
  ArrowDown01Icon,
  ArrowUpRight01Icon,
  Link01Icon,
  LinkSquare01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useRouterState } from "@tanstack/react-router";
import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useStoredJson, writeStoredJson } from "@/shared/lib";
import { useSidebar } from "@/shared/ui/shadcn";
import { navKeys, resourceViews } from "../model/nav";
import { useNavBadges } from "../model/use-nav-badges";
import type { NavGroup } from "../model/nav-groups";
import { SegmentThumb } from "@/shared/ui/data";
import {
  GROUPS_KEY,
  parseFavorites,
  useFavorites,
  useNavigationSections,
} from "../model/nav-sections";
import { ICON, PageRow, ROW, ResourceRow, ViewRow } from "./nav-rows";
import { RAIL_BUTTON, RailHint } from "./nav-rail";
import { BadgesContext } from "./nav-badges";
import { HomeRow, HubRow } from "./nav-hub";

function SectionLabel({ children }: { readonly children: ReactNode }): ReactElement {
  return (
    <p className="flex h-6 items-end px-2 pb-1 text-2xs font-medium text-text-tertiary">
      {children}
    </p>
  );
}

function Favorites({
  resources,
}: {
  readonly resources: readonly AdminResource[];
}): ReactElement | null {
  const { t } = useTranslation();
  const { pinned } = useFavorites();
  const items = resources
    .flatMap(resourceViews)
    .filter((item) => pinned.includes(item.key))
    .sort((left, right) => pinned.indexOf(left.key) - pinned.indexOf(right.key));
  if (items.length === 0) return null;
  return (
    <div className="mt-3">
      <SectionLabel>{t(($) => $.shell.favorites)}</SectionLabel>
      <ul className="flex flex-col gap-0.5">
        {items.map((item) => (
          <ViewRow key={item.key} item={item} nested={false} />
        ))}
      </ul>
    </div>
  );
}

function GroupLabel({
  group,
  open,
  onToggle,
}: {
  readonly group: NavGroup;
  readonly open: boolean;
  readonly onToggle: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const name =
    group.concept === undefined
      ? (group.label ?? "")
      : t(($) => $.shell.groups[group.concept ?? "records"]);
  return (
    <button
      type="button"
      data-slot="nav-group"
      aria-expanded={open}
      aria-label={
        open
          ? t(($) => $.shell.hideGroup, { group: name })
          : t(($) => $.shell.showGroup, { group: name })
      }
      onClick={onToggle}
      className="group/label flex h-7 w-full cursor-pointer items-end gap-1 rounded-sm px-2 pb-1 text-start text-2xs font-medium text-text-tertiary outline-none transition-colors duration-instant hover:text-text-secondary focus-visible:focus-inset"
    >
      <span className="truncate">{name}</span>
      <HugeiconsIcon
        icon={ArrowDown01Icon}
        strokeWidth={1.5}
        className={cn(
          "size-3 shrink-0 opacity-0 transition-[opacity,transform] duration-fast group-hover/label:opacity-100 group-focus-visible/label:opacity-100",
          !open && "-rotate-90 opacity-100",
        )}
      />
    </button>
  );
}

export interface NavigationLink {
  readonly label: string;
  readonly href: string;
  readonly icon?: ReactNode;
  readonly badge?: ReactNode;
}

export interface NavigationProps {
  readonly section?: string;
  readonly compact?: boolean;
  readonly links?: readonly NavigationLink[];
  readonly className?: string;
}

const NEW_TAB = { target: "_blank", rel: "noopener" } as const;

function isExternal(href: string): boolean {
  return URL.canParse(href) && new URL(href).origin !== window.location.origin;
}

function LinkRow({
  link,
  rail,
}: {
  readonly link: NavigationLink;
  readonly rail: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const external = isExternal(link.href);
  const anchor = (
    <a
      href={link.href}
      data-slot="nav-link"
      aria-label={rail ? link.label : undefined}
      className={rail ? RAIL_BUTTON : ROW}
      {...(external ? NEW_TAB : {})}
    >
      <span
        data-slot="nav-link-icon"
        className={cn(ICON, "flex items-center justify-center [&>svg]:size-4")}
      >
        {link.icon ?? (
          <HugeiconsIcon icon={external ? LinkSquare01Icon : Link01Icon} strokeWidth={1.5} />
        )}
      </span>
      {rail ? null : <span className="truncate">{link.label}</span>}
      {rail || !external ? null : (
        <span data-slot="nav-link-external" className="flex shrink-0 items-center text-icon">
          <HugeiconsIcon icon={ArrowUpRight01Icon} strokeWidth={1.5} className="size-3.5" />
          <span className="sr-only">{t(($) => $.shell.newTab)}</span>
        </span>
      )}
      {rail || link.badge === undefined ? null : <span className="ms-auto">{link.badge}</span>}
    </a>
  );
  return <li>{rail ? <RailHint label={link.label}>{anchor}</RailHint> : anchor}</li>;
}

export function Navigation({ section, compact, links, className }: NavigationProps): ReactElement {
  const { t } = useTranslation();
  const { state, isMobile } = useSidebar();
  const rail = compact ?? (state === "collapsed" && !isMobile);
  const { groups: all, listed, pages } = useNavigationSections();
  const badges = useNavBadges();
  const groups = section === undefined ? all : all.filter((group) => group.id === section);
  const resources = all.flatMap((group) =>
    group.items.flatMap((def) => listed.filter((resource) => resource.def === def)),
  );
  const keys = navKeys(resources.map(({ def }) => def.name));
  const keyOf = (name: string) => keys[resources.findIndex(({ def }) => def.name === name)];
  const collapsed = useStoredJson(GROUPS_KEY, parseFavorites);
  const toggle = (id: string) =>
    writeStoredJson(
      GROUPS_KEY,
      collapsed.includes(id) ? collapsed.filter((item) => item !== id) : [...collapsed, id],
    );
  const path = useRouterState({ select: (state) => state.location.href });
  return (
    <BadgesContext value={badges}>
      <nav
        aria-label={t(($) => $.shell.navigation)}
        className={cn(
          "group/nav relative min-h-0 flex-1 overflow-y-auto p-2",
          rail && "pt-1",
          className,
        )}
      >
        <SegmentThumb
          slot="nav-highlight"
          className="rounded-md bg-chrome-active"
          watch={`${path} ${rail} ${section ?? ""} ${collapsed.join(",")}`}
        />
        {section === undefined ? (
          <ul className={cn("flex flex-col", rail ? "items-center gap-1" : "gap-0.5")}>
            <HomeRow rail={rail} />
            {pages.map((page) => (
              <PageRow key={page.path} page={page} rail={rail} />
            ))}
          </ul>
        ) : null}
        {groups.map((group) => {
          const open = rail || section !== undefined || !collapsed.includes(group.id);
          return (
            <div
              key={group.id}
              data-slot="nav-section"
              className={section === undefined ? (rail ? "mt-1" : "mt-2") : undefined}
            >
              {section !== undefined ? null : rail ? (
                <hr aria-hidden className="mx-auto mb-1 w-4 border-border" />
              ) : (
                <GroupLabel group={group} open={open} onToggle={() => toggle(group.id)} />
              )}
              {open ? (
                <ul className={cn("flex flex-col", rail ? "items-center gap-1" : "gap-0.5")}>
                  {group.entries.flatMap((entry) =>
                    entry.kind === "hub" ? (
                      <HubRow key={entry.id} hub={entry} rail={rail} resources={listed} />
                    ) : entry.kind === "page" ? (
                      <PageRow
                        key={entry.page.path}
                        page={entry.page}
                        rail={rail}
                        {...(entry.label === undefined ? {} : { label: entry.label })}
                      />
                    ) : (
                      listed
                        .filter((resource) => resource.def === entry.def)
                        .map((resource) => (
                          <ResourceRow
                            key={entry.def.name}
                            resource={resource}
                            keys={keyOf(entry.def.name)}
                            rail={rail}
                            leaf={entry}
                          />
                        ))
                    ),
                  )}
                </ul>
              ) : null}
            </div>
          );
        })}
        {links === undefined || links.length === 0 ? null : (
          <ul
            data-slot="nav-links"
            className={cn("mt-2 flex flex-col", rail ? "items-center gap-1" : "gap-0.5")}
          >
            {links.map((link) => (
              <LinkRow key={link.href} link={link} rail={rail} />
            ))}
          </ul>
        )}
        {rail || section !== undefined ? null : <Favorites resources={resources} />}
      </nav>
    </BadgesContext>
  );
}
