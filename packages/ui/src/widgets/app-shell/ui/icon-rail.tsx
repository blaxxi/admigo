import {
  Archive02Icon,
  Book02Icon,
  CheckListIcon,
  CommandLineIcon,
  GlobalIcon,
  DashboardSquare01Icon,
  MoneyBag02Icon,
  Radar01Icon,
  ServerStack01Icon,
  SaleTag01Icon,
  Settings02Icon,
  TruckIcon,
  UserGroup03Icon,
} from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link, useMatchRoute, useRouterState } from "@tanstack/react-router";
import { cn } from "cn";
import { createContext, useContext, useEffect } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ResourceIcon } from "@/entities/resource";
import { NAV_GROUP_NAMES, ROUTE_PATHS, useHomeLink } from "@/shared/config";
import type { NavGroupName, PageNav } from "@/shared/config";
import { Tooltip, TooltipContent, TooltipTrigger, useSidebar } from "@/shared/ui/shadcn";
import { BESIDE } from "./rail-tip";
import type { NavGroup } from "../model/nav-groups";
import { useCurrentPlace } from "../model/use-current";
import { AccountMenu } from "./account-menu";
import { Navigation } from "./nav";
import { useNavigationSections } from "../model/nav-sections";
import { useCollapsibleNavigation, useShell } from "./shell";
import { AdmigoBadge, MobileNavigation, WorkspaceSwitcher } from "./sidebar";

const SECTION_ICONS: Readonly<Record<NavGroupName, IconSvgElement>> = {
  work: CheckListIcon,
  team: UserGroup03Icon,
  billing: MoneyBag02Icon,
  sales: SaleTag01Icon,
  catalog: Book02Icon,
  developers: CommandLineIcon,
  fleet: TruckIcon,
  logistics: GlobalIcon,
  monitoring: Radar01Icon,
  settings: Settings02Icon,
  records: Archive02Icon,
  system: ServerStack01Icon,
};
const HINT_DELAY_MS = 120;
const SIDE_OFFSET = 8;
const BUTTON =
  "relative flex size-8 items-center justify-center rounded-md text-icon outline-none transition-colors duration-instant hover:bg-fill-subtle hover:text-text-strong focus-visible:focus-inset aria-[current=page]:bg-chrome-active aria-[current=page]:text-chrome-active-text aria-pressed:bg-fill aria-pressed:text-text-strong";

function useSectionName(): (group: NavGroup) => string {
  const { t } = useTranslation();
  return (group) =>
    group.concept === undefined
      ? (group.label ?? "")
      : t(($) => $.shell.groups[group.concept ?? "records"]);
}

function useActiveSection(): NavGroup | undefined {
  const { groups } = useNavigationSections();
  const { section } = useShell();
  const place = useCurrentPlace();
  const picked = groups.find((group) => group.id === section);
  const here = groups.find((group) => group.items.some((def) => def.name === place.resource));
  return picked ?? here ?? groups[0];
}

const CaptionsContext = createContext(true);

const ITEM =
  "relative flex w-full flex-col items-center gap-1 rounded-lg px-1 py-2 text-icon transition-colors duration-instant hover:bg-fill-subtle hover:text-text-strong has-[[aria-current=page]]:bg-chrome-active has-[[aria-current=page]]:text-chrome-active-text has-[[aria-pressed=true]]:text-text-strong has-[[data-here=true]]:bg-fill has-[[data-here=true]]:text-text-strong";
const CAPTION =
  "line-clamp-2 max-w-full text-center text-xs/4 font-medium break-words hyphens-auto";
const OVERLAY =
  "absolute inset-0 cursor-pointer rounded-lg outline-none transition-colors duration-instant focus-visible:focus-inset";

function RailItem({
  label,
  icon,
  render,
}: {
  readonly label: string;
  readonly icon: ReactElement;
  readonly render: (className: string, children?: ReactElement) => ReactElement;
}): ReactElement {
  const captions = useContext(CaptionsContext);
  if (!captions) return <Hint label={label}>{render(BUTTON, icon)}</Hint>;
  return (
    <div data-slot="rail-item" className={ITEM}>
      {icon}
      <span aria-hidden data-slot="rail-caption" className={CAPTION}>
        {label}
      </span>
      {render(OVERLAY)}
    </div>
  );
}

function Hint({ label, children }: { readonly label: string; readonly children: ReactElement }) {
  const { open } = useSidebar();
  if (open) return children;
  return (
    <Tooltip>
      <TooltipTrigger delay={HINT_DELAY_MS} render={children} />
      <TooltipContent {...BESIDE} sideOffset={SIDE_OFFSET}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

function sectionConcept(group: NavGroup): NavGroupName | undefined {
  const label = group.label?.toLocaleLowerCase();
  return group.concept ?? NAV_GROUP_NAMES.find((name) => name === label);
}

function SectionIcon({ group }: { readonly group: NavGroup }): ReactElement {
  const concept = sectionConcept(group);
  const first = group.items[0];
  if (concept === undefined && first !== undefined)
    return <ResourceIcon def={first} className="size-4" />;
  return (
    <HugeiconsIcon
      icon={SECTION_ICONS[concept ?? "records"]}
      strokeWidth={1.5}
      className="size-4"
    />
  );
}

function SectionButtons(): ReactElement {
  const { groups } = useNavigationSections();
  const { setSection } = useShell();
  const { open, setOpen } = useSidebar();
  const active = useActiveSection();
  const name = useSectionName();
  const place = useCurrentPlace();
  return (
    <ul className="flex flex-col items-center gap-1">
      {groups.map((group) => {
        const pressed = open && group.id === active?.id;
        const here = group.items.some((def) => def.name === place.resource);
        return (
          <li key={group.id} className="w-full">
            <RailItem
              label={name(group)}
              icon={<SectionIcon group={group} />}
              render={(className, children) => (
                <button
                  type="button"
                  data-slot="rail-section"
                  aria-label={name(group)}
                  aria-pressed={pressed}
                  data-here={here}
                  onClick={() => {
                    if (pressed) {
                      setOpen(false);
                      return;
                    }
                    setSection(group.id);
                    setOpen(true);
                  }}
                  className={className}
                >
                  {children}
                </button>
              )}
            />
          </li>
        );
      })}
    </ul>
  );
}

function HomeButton(): ReactElement {
  const home = useHomeLink();
  const matchRoute = useMatchRoute();
  const name = home.label;
  const current = matchRoute({ to: ROUTE_PATHS.home }) === false ? undefined : "page";
  return (
    <RailItem
      label={name}
      icon={home.icon("size-4")}
      render={(className, children) => (
        <Link to={ROUTE_PATHS.home} aria-label={name} aria-current={current} className={className}>
          {children}
        </Link>
      )}
    />
  );
}

function PageButton({ page }: { readonly page: PageNav }): ReactElement {
  const matchRoute = useMatchRoute();
  const name = page.label ?? page.path;
  const current = matchRoute({ to: page.path }) === false ? undefined : "page";
  const icon =
    page.icon === undefined ? (
      <HugeiconsIcon icon={DashboardSquare01Icon} strokeWidth={1.5} className="size-4" />
    ) : (
      <span className="flex size-4 items-center justify-center [&>svg]:size-4">{page.icon}</span>
    );
  return (
    <RailItem
      label={name}
      icon={icon}
      render={(className, children) => (
        <Link to={page.path} aria-label={name} aria-current={current} className={className}>
          {children}
        </Link>
      )}
    />
  );
}

function PageButtons(): ReactElement | null {
  const { pages } = useNavigationSections();
  if (pages.length === 0) return null;
  return (
    <ul className="flex w-full flex-col items-center gap-1">
      {pages.map((page) => (
        <li key={page.path} className="w-full">
          <PageButton page={page} />
        </li>
      ))}
    </ul>
  );
}

function ForgetPickOnNavigate(): null {
  const path = useRouterState({ select: (state) => state.location.pathname });
  const { setSection } = useShell();
  useEffect(() => setSection(undefined), [path, setSection]);
  return null;
}

export interface IconRailProps {
  readonly captions?: boolean;
  readonly header?: ReactNode;
  readonly children?: ReactNode;
  readonly footer?: ReactNode;
  readonly className?: string;
}

export function IconRail({
  captions = true,
  header,
  children,
  footer,
  className,
}: IconRailProps): ReactElement {
  const { t } = useTranslation();
  return (
    <CaptionsContext value={captions}>
      <div data-shell-nav className="hidden min-h-0 [grid-area:nav] lg:flex">
        <ForgetPickOnNavigate />
        <div
          data-chrome
          data-slot="icon-rail"
          className={cn(
            "flex flex-col items-center border-e-(length:--admigo-chrome-edge) border-chrome-border pb-2",
            captions ? "w-18" : "w-14",
            className,
          )}
        >
          {header ?? <WorkspaceSwitcher compact />}
          <nav
            aria-label={t(($) => $.shell.sections)}
            className={cn("flex w-full flex-col items-center", captions ? "gap-1 px-1.5" : "gap-1")}
          >
            <HomeButton />
            <PageButtons />
            <span aria-hidden className="my-1 h-px w-5 bg-border" />
            <SectionButtons />
            {children}
          </nav>
          <div data-slot="rail-footer" className="mt-auto flex flex-col items-center gap-1">
            {footer ?? (
              <>
                <AccountMenu compact />
                <AdmigoBadge compact caption={captions} />
              </>
            )}
          </div>
        </div>
        <MobileNavigation />
      </div>
    </CaptionsContext>
  );
}

export interface SectionPanelProps {
  readonly children?: ReactNode;
  readonly className?: string;
}

export function SectionPanel({ children, className }: SectionPanelProps): ReactElement {
  useCollapsibleNavigation();
  const { open } = useSidebar();
  const active = useActiveSection();
  const name = useSectionName();
  return (
    <div
      data-slot="sidebar"
      data-state={open ? "expanded" : "collapsed"}
      inert={!open}
      className={cn(
        "hidden min-h-0 overflow-hidden transition-[width] duration-slow ease-out [grid-area:panel] lg:flex",
        open ? "w-56" : "w-0",
      )}
    >
      <div
        data-chrome
        data-slot="section-panel"
        className={cn(
          "flex w-56 shrink-0 flex-col border-e-(length:--admigo-chrome-edge) border-chrome-border",
          className,
        )}
      >
        <h2 className="flex h-(--app-header-h) shrink-0 items-center px-4 text-sm font-semibold text-text-strong">
          {active === undefined ? null : name(active)}
        </h2>
        {children ??
          (active === undefined ? null : <Navigation section={active.id} compact={false} />)}
      </div>
    </div>
  );
}
