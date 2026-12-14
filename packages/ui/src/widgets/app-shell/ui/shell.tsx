import { useHotkey } from "@tanstack/react-hotkeys";
import { useRouterState } from "@tanstack/react-router";
import { cn } from "cn";
import { createContext, use, useEffect, useMemo, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSettings } from "@/shared/config";
import { useFormat } from "@/shared/i18n";
import { whenIdle } from "@/shared/lib";
import { preloadMarkdown } from "@/shared/ui/rich";
import { SidebarProvider, useSidebar } from "@/shared/ui/shadcn";
import { AboutDialog } from "./about-dialog";
import { DocumentTitle } from "./document-title";
import { HeaderSlotProvider } from "./header-slot";
import { useNavigationHotkeys } from "../model/nav-sections";
import { PageCrumbsProvider } from "../model/page-crumbs";
import { PaletteRegion } from "./palette-region";
import { SHORTCUTS, ShortcutsSheet } from "./shortcuts-sheet";

const SIDEBAR_COOKIE = "admigo_sidebar";

interface ShellState {
  readonly openSearch: () => void;
  readonly openShortcuts: () => void;
  readonly openAbout: () => void;
  readonly section: string | undefined;
  readonly setSection: (section: string | undefined) => void;
  readonly collapsible: boolean;
  readonly registerCollapsible: () => () => void;
}

const ShellContext = createContext<ShellState | undefined>(undefined);

export function useShell(): ShellState {
  const state = use(ShellContext);
  if (state === undefined)
    throw new Error("Shell building blocks must be rendered inside <Shell>.");
  return state;
}

export function useCollapsibleNavigation(): void {
  const { registerCollapsible } = useShell();
  useEffect(registerCollapsible, [registerCollapsible]);
}

function sidebarOpenFromCookie(): boolean {
  const entry = document.cookie
    .split("; ")
    .find((cookie) => cookie.startsWith(`${SIDEBAR_COOKIE}=`));
  return entry?.split("=")[1] !== "false";
}

function anotherDialogIsOpen(): boolean {
  return document.querySelector('[role="dialog"], [role="alertdialog"]') !== null;
}

function CloseOnNavigate(): null {
  const href = useRouterState({ select: (state) => state.location.href });
  const { setOpenMobile } = useSidebar();
  useEffect(() => setOpenMobile(false), [href, setOpenMobile]);
  return null;
}

function NavigationHotkeys(): null {
  useNavigationHotkeys();
  return null;
}

function SkipLink(): ReactElement {
  const { t } = useTranslation();
  return (
    <a
      href="#admigo-main"
      onClick={(event) => {
        event.preventDefault();
        document.getElementById("admigo-main")?.focus();
      }}
      className="sr-only z-50 rounded-md bg-popover px-3 py-2 text-sm shadow-pop focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus-visible:focus-ring"
    >
      {t(($) => $.shell.skipToContent)}
    </a>
  );
}

export interface ShellProps {
  readonly children: ReactNode;
  readonly className?: string;
  readonly collapsed?: boolean;
  readonly defaultCollapsed?: boolean;
  readonly onCollapsedChange?: (collapsed: boolean) => void;
}

export function Shell({
  children,
  className,
  collapsed,
  defaultCollapsed,
  onCollapsedChange,
}: ShellProps): ReactElement {
  const [defaultOpen] = useState(() =>
    defaultCollapsed === undefined ? sidebarOpenFromCookie() : !defaultCollapsed,
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [section, setSection] = useState<string | undefined>(undefined);
  const [collapsibles, setCollapsibles] = useState(0);
  const { embedded } = useSettings();
  const { entry } = useFormat();

  useEffect(
    () =>
      whenIdle(() => {
        preloadMarkdown();
        void entry.loadNatural();
      }),
    [entry],
  );

  useHotkey(SHORTCUTS.search, () => {
    if (searchOpen || !anotherDialogIsOpen()) setSearchOpen((open) => !open);
  });
  useHotkey(SHORTCUTS.help, () => {
    if (!anotherDialogIsOpen()) setHelpOpen(true);
  });

  const state = useMemo<ShellState>(
    () => ({
      openSearch: () => setSearchOpen(true),
      openShortcuts: () => setHelpOpen(true),
      openAbout: () => setAboutOpen(true),
      section,
      setSection,
      collapsible: collapsibles > 0,
      registerCollapsible: () => {
        setCollapsibles((count) => count + 1);
        return () => setCollapsibles((count) => count - 1);
      },
    }),
    [section, collapsibles],
  );

  return (
    <ShellContext value={state}>
      <HeaderSlotProvider>
        <PageCrumbsProvider>
          <SidebarProvider
            defaultOpen={defaultOpen}
            {...(collapsed !== undefined && { open: !collapsed })}
            {...(onCollapsedChange !== undefined && {
              onOpenChange: (open: boolean) => onCollapsedChange(!open),
            })}
            data-slot="shell"
            className={cn(
              "grid h-app min-h-0 overflow-clip bg-chrome",
              "grid-cols-[auto_auto_minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)]",
              "[grid-template-areas:'top_top_top'_'nav_panel_main']",
              className,
            )}
          >
            <SkipLink />
            <CloseOnNavigate />
            <NavigationHotkeys />
            {embedded === true ? null : <DocumentTitle />}
            {children}
            <PaletteRegion
              open={searchOpen}
              onOpenChange={setSearchOpen}
              onAbout={() => setAboutOpen(true)}
            />
            <ShortcutsSheet open={helpOpen} onOpenChange={setHelpOpen} />
            <AboutDialog open={aboutOpen} onOpenChange={setAboutOpen} />
          </SidebarProvider>
        </PageCrumbsProvider>
      </HeaderSlotProvider>
    </ShellContext>
  );
}

export interface MainProps {
  readonly children: ReactNode;
  readonly className?: string;
}

export function Main({ children, className }: MainProps): ReactElement {
  return (
    <main
      id="admigo-main"
      tabIndex={-1}
      data-slot="sidebar-inset"
      className={cn(
        "relative flex min-h-0 min-w-0 flex-col overflow-clip bg-background outline-none [grid-area:main] lg:m-(--admigo-panel-gap) lg:rounded-(--admigo-panel-radius) lg:border-(length:--admigo-panel-border-width) lg:border-(--admigo-panel-edge) lg:shadow-(--admigo-panel-shadow) lg:[[data-shell-nav]~&]:ms-0 lg:[[data-slot=top-bar]~&]:mt-0",
        className,
      )}
    >
      {children}
    </main>
  );
}
