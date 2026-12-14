import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { createLink, useNavigate, useParams } from "@tanstack/react-router";
import { cn } from "cn";
import type { ComponentProps, ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useRecordFace } from "@/entities/resource";
import { useTenancy } from "@/entities/tenant";
import type { Tenancy } from "@/entities/tenant";
import { ROUTE_PATHS, useSettings } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import { AppLogo, Attribution, AttributionMark, BrandName } from "@/shared/ui/brand";
import { EntityAvatar } from "@/shared/ui/identity";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  Sidebar as SidebarRoot,
  useSidebar,
} from "@/shared/ui/shadcn";
import { AccountMenu } from "./account-menu";
import { Navigation } from "./nav";
import { RailTip } from "./rail-tip";
import { useCollapsibleNavigation, useShell } from "./shell";

function PlainAnchor(props: ComponentProps<"a">): ReactElement {
  return <a {...props} aria-current={undefined} data-status={undefined} />;
}

const BrandLink = createLink(PlainAnchor);

function TenantMark({ tenancy }: { readonly tenancy: Tenancy }): ReactElement {
  const face = useRecordFace();
  const current = tenancy.current;
  if (current === undefined) return <AppLogo />;
  const known = face(tenancy.resource.def, current);
  return (
    <EntityAvatar
      name={known.title ?? String(known.id)}
      hueKey={known.hueKey}
      shape="thing"
      size={20}
    />
  );
}

function TenantItems({ tenancy }: { readonly tenancy: Tenancy }): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const face = useRecordFace();
  const navigate = useNavigate();
  const { id } = useParams({ strict: false });
  const { resource } = useParams({ strict: false });
  const def = tenancy.resource.def;
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>
        {t(($) => $.tenant.switchTo, {
          resource: label.resourceOneInline(def) ?? label.resourceInline(def),
        })}
      </DropdownMenuLabel>
      <DropdownMenuRadioGroup
        value={tenancy.currentId ?? ""}
        onValueChange={(next: unknown) => {
          if (typeof next !== "string" || next === tenancy.currentId) return;
          tenancy.select(next);
          if (id !== undefined && resource !== undefined)
            void navigate({ to: ROUTE_PATHS.list, params: { resource } });
        }}
      >
        {(tenancy.records ?? []).map((record) => {
          const known = face(def, record);
          const value = String(known.id);
          return (
            <DropdownMenuRadioItem key={value} value={value}>
              <EntityAvatar
                name={known.title ?? value}
                hueKey={known.hueKey}
                shape="thing"
                size={20}
              />
              <span className="truncate">{known.title ?? value}</span>
            </DropdownMenuRadioItem>
          );
        })}
      </DropdownMenuRadioGroup>
    </DropdownMenuGroup>
  );
}

export interface WorkspaceSwitcherProps {
  readonly compact?: boolean;
}

export function WorkspaceSwitcher({ compact }: WorkspaceSwitcherProps): ReactElement {
  const rail = useCompact(compact);
  const { brand } = useSettings();
  const tenancy = useTenancy();
  const face = useRecordFace();
  const name =
    tenancy?.current === undefined
      ? brand.name
      : (face(tenancy.resource.def, tenancy.current).title ?? brand.name);
  return (
    <div
      className={cn(
        "flex h-(--app-header-h) shrink-0 items-center",
        rail ? "justify-center" : "min-w-0 px-2",
      )}
    >
      <RailTip
        rail={rail}
        label={brand.caption === undefined ? name : `${name} · ${brand.caption}`}
      >
        {tenancy === undefined ? (
          <BrandLink
            to={brand.href ?? ROUTE_PATHS.home}
            data-slot="workspace-switcher"
            className={cn(
              TRIGGER,
              rail ? "size-8 justify-center" : "min-h-(--nav-item-h) w-full gap-2 px-2 py-0.5",
            )}
          >
            <AppLogo />
            {rail ? (
              <span className="sr-only">{name}</span>
            ) : (
              <BrandName name={name} className="text-sm" />
            )}
          </BrandLink>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger
              data-slot="workspace-switcher"
              className={cn(
                TRIGGER,
                "data-popup-open:bg-fill",
                rail ? "size-8 justify-center" : "min-h-(--nav-item-h) w-full gap-2 px-2 py-0.5",
              )}
            >
              <TenantMark tenancy={tenancy} />
              {rail ? (
                <span className="sr-only">{name}</span>
              ) : (
                <>
                  <BrandName name={name} className="text-sm" />
                  <HugeiconsIcon
                    data-slot="chevron"
                    icon={ArrowDown01Icon}
                    strokeWidth={1.5}
                    className="ms-auto size-3 shrink-0 text-icon"
                  />
                </>
              )}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" sideOffset={4} className="w-60">
              <TenantItems tenancy={tenancy} />
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </RailTip>
    </div>
  );
}

const TRIGGER =
  "flex items-center rounded-md outline-none transition-colors duration-instant hover:bg-fill-subtle focus-visible:focus-inset";

function useCompact(compact: boolean | undefined): boolean {
  const { state, isMobile } = useSidebar();
  return compact ?? (state === "collapsed" && !isMobile);
}

export interface AdmigoBadgeProps {
  readonly compact?: boolean;
  readonly caption?: boolean;
  readonly side?: "right" | "bottom";
}

export function AdmigoBadge({ compact, caption, side }: AdmigoBadgeProps): ReactElement | null {
  const { attribution } = useSettings();
  const { openAbout } = useShell();
  const rail = useCompact(compact);
  if (!attribution) return null;
  return rail ? (
    <AttributionMark onOpen={openAbout} side={side} caption={caption} />
  ) : (
    <Attribution onOpen={openAbout} />
  );
}

export interface SidebarProps {
  readonly header?: ReactNode;
  readonly children?: ReactNode;
  readonly footer?: ReactNode;
  readonly className?: string;
}

function SidebarBody({ header, children, footer }: SidebarProps): ReactElement {
  const rail = useCompact(undefined);
  const { attribution } = useSettings();
  return (
    <div data-chrome className="flex h-full min-h-0 flex-col">
      {header ?? <WorkspaceSwitcher />}
      {children ?? <Navigation />}
      <div
        data-slot="sidebar-footer"
        className={cn("flex shrink-0 flex-col p-2", rail ? "items-center gap-1" : "gap-2")}
      >
        {footer ?? (
          <>
            <AccountMenu />
            {attribution && !rail ? <hr className="mx-2 border-border" /> : null}
            <AdmigoBadge />
          </>
        )}
      </div>
    </div>
  );
}

export function MobileNavigation(): ReactElement | null {
  const { isMobile } = useSidebar();
  if (!isMobile) return null;
  return (
    <SidebarRoot collapsible="offcanvas">
      <SidebarBody />
    </SidebarRoot>
  );
}

export function Sidebar({ className, ...slots }: SidebarProps): ReactElement {
  useCollapsibleNavigation();
  return (
    <div data-shell-nav className="min-h-0 [grid-area:nav]">
      <SidebarRoot
        collapsible="icon"
        className={cn("border-e-(length:--admigo-chrome-edge) border-chrome-border", className)}
      >
        <SidebarBody {...slots} />
      </SidebarRoot>
    </div>
  );
}
