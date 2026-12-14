import { HelpCircleIcon, Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { formatForDisplay } from "@tanstack/react-hotkeys";
import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ThemeSwitch } from "@/features/switch-appearance";
import { Button, Kbd, SidebarTrigger } from "@/shared/ui/shadcn";
import { ContentLocaleMenu } from "./content-locale-menu";
import { Crumbs } from "./crumbs";
import { HeaderSlotTarget } from "./header-slot";
import { useShell } from "./shell";
import { SHORTCUTS } from "./shortcuts-sheet";

export function NavTrigger(): ReactElement {
  const { t } = useTranslation();
  const { collapsible } = useShell();
  return (
    <span data-slot="nav-trigger" className={cn("flex items-center", !collapsible && "lg:hidden")}>
      <SidebarTrigger
        aria-label={t(($) => $.shell.toggleSidebar)}
        aria-keyshortcuts="Meta+B Control+B"
        className="text-icon transition-colors hover:text-text-strong"
      />
      <span aria-hidden className="mx-2 h-4 w-px shrink-0 bg-border" />
    </span>
  );
}

export function SearchButton(): ReactElement {
  const { t } = useTranslation();
  const { openSearch } = useShell();
  return (
    <button
      type="button"
      data-slot="search-button"
      onClick={openSearch}
      aria-keyshortcuts="Meta+K Control+K"
      className="group/search flex h-(--control-h) shrink-0 items-center gap-1.5 rounded-md bg-fill-subtle px-2 text-sm text-text-secondary outline-none transition-colors duration-instant hover:bg-fill focus-visible:focus-ring max-lg:w-(--control-h) max-lg:justify-center max-lg:px-0 lg:w-60 lg:min-w-40 lg:shrink-10000 xl:min-w-max"
    >
      <HugeiconsIcon
        icon={Search01Icon}
        strokeWidth={1.5}
        className="size-3.5 shrink-0 text-icon"
      />
      <span className="truncate max-lg:sr-only">{t(($) => $.shell.searchHint)}</span>
      <Kbd aria-hidden className="ms-auto max-lg:hidden">
        {formatForDisplay(SHORTCUTS.search)}
      </Kbd>
    </button>
  );
}

export function ShortcutsButton(): ReactElement {
  const { t } = useTranslation();
  const { openShortcuts } = useShell();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={t(($) => $.shell.shortcutsButton)}
      aria-keyshortcuts="Shift+?"
      onClick={openShortcuts}
      className="text-icon transition-colors hover:text-text-strong max-sm:hidden"
    >
      <HugeiconsIcon icon={HelpCircleIcon} strokeWidth={1.5} />
    </Button>
  );
}

export function HeaderActions(): ReactElement {
  return <HeaderSlotTarget />;
}

export interface HeaderToolsProps {
  readonly themeSwitch?: boolean;
}

export function HeaderTools({ themeSwitch = true }: HeaderToolsProps): ReactElement {
  return (
    <>
      <SearchButton />
      <ContentLocaleMenu />
      {themeSwitch ? <ThemeSwitch /> : null}
      <ShortcutsButton />
    </>
  );
}

export interface HeaderProps {
  readonly children?: ReactNode;
  readonly className?: string;
  readonly themeSwitch?: boolean;
}

export function Header({ children, className, themeSwitch = true }: HeaderProps): ReactElement {
  return (
    <header
      data-slot="app-header"
      className={cn(
        "flex h-(--app-header-h) shrink-0 items-center gap-2 border-b border-border bg-background px-3",
        className,
      )}
    >
      {children ?? (
        <>
          <NavTrigger />
          <Crumbs />
          <HeaderActions />
          <HeaderTools themeSwitch={themeSwitch} />
        </>
      )}
    </header>
  );
}
