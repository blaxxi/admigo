import { LanguageSquareIcon, Logout03Icon, UnfoldMoreIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { FieldDef, Query } from "@admigo/core";
import { skipToken, useQuery } from "@tanstack/react-query";
import { upperFirst } from "es-toolkit/string";
import { relationResource } from "@/entities/resource";
import { useSession } from "@/entities/session";
import { useTenancy } from "@/entities/tenant";
import { useAdmin } from "@/shared/api";
import { languageName, safeHref, useNotify } from "@/shared/lib";
import { useLabel, useUiLocale } from "@/shared/i18n";
import type { AuthUser } from "@/shared/auth";
import { EntityAvatar } from "@/shared/ui/identity";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  useSidebar,
} from "@/shared/ui/shadcn";
import { RailTip } from "./rail-tip";

const GUEST = "guest";

function hueKey(user: AuthUser | undefined): string {
  return user === undefined ? GUEST : `user:${String(user.id ?? user.name)}`;
}

const QUIET =
  "[--hue-bg:var(--fill)]! [--hue-fg:var(--text-secondary)]! [--hue-fill:var(--fill)]! [--hue-ink:var(--text-strong)]!";

function Avatar({
  user,
  label,
  size = 28,
  quiet = false,
}: {
  readonly user?: AuthUser;
  readonly label: string;
  readonly size?: 20 | 28 | 32;
  readonly quiet?: boolean;
}) {
  return (
    <EntityAvatar
      name={user?.name ?? label}
      hueKey={hueKey(user)}
      shape="person"
      size={size}
      src={user?.avatarUrl}
      {...(quiet && { className: QUIET })}
    />
  );
}

const ROLE = /^(role|access|permission)$/i;
const ONE = { kind: "offset", page: 1, perPage: 1 } as const;
const ROLE_KEY = "workspace-role";

function belongsTo(field: FieldDef, resource: string): boolean {
  return field.type === "relation" && relationResource(field) === resource;
}

function useWorkspaceRole(user: AuthUser | undefined): string | undefined {
  const admin = useAdmin();
  const label = useLabel();
  const tenancy = useTenancy();
  const workspace = tenancy?.resource.def.name;
  const plans = admin.resources.flatMap((resource) => {
    if (workspace === undefined) return [];
    const { def } = resource;
    const role = def.fields.find((field) => ROLE.test(field.name));
    const place = def.fields.find((field) => belongsTo(field, workspace));
    const key = def.key ?? [];
    const person = def.fields.find(
      (field) =>
        field.type === "relation" &&
        field !== place &&
        key.includes(field.name) &&
        relationResource(field) !== undefined &&
        relationResource(field) !== workspace,
    );
    const scoped = key.some((name) => !def.fields.some((field) => field.name === name));
    const placed = place === undefined ? scoped : key.includes(place.name);
    return role === undefined || person === undefined || !placed
      ? []
      : [{ resource, role, place, person }];
  });
  const [plan] = plans;
  const membership = plan?.resource;
  const query: Query = {
    filters:
      plan === undefined || tenancy?.currentId === undefined || user === undefined
        ? []
        : [
            ...(plan.place === undefined
              ? []
              : [{ field: plan.place.name, op: "eq" as const, value: tenancy.currentId }]),
            { field: plan.person.name, op: "eq", value: user.id },
          ],
    sort: [],
    page: ONE,
  };
  const found = useQuery({
    queryKey: [ROLE_KEY, membership?.def.name, query],
    queryFn:
      membership === undefined || plan === undefined || query.filters.length === 0
        ? skipToken
        : ({ signal }) => membership.list(query, { signal }),
    retry: false,
  });
  const value = plan === undefined ? undefined : found.data?.items[0]?.[plan.role.name];
  if (plan === undefined || membership === undefined) return undefined;
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  return plan.role.type === "enum"
    ? label.enumValue(membership.def, plan.role, value)
    : upperFirst(String(value));
}

function Identity({
  user,
  name,
  email,
  via,
}: {
  readonly user?: AuthUser;
  readonly name: string;
  readonly email: boolean;
  readonly via: string | undefined;
}) {
  const workspaceRole = useWorkspaceRole(user);
  const role = workspaceRole ?? user?.role;
  return (
    <div data-slot="account-identity" className="flex min-w-0 items-center gap-2.5 px-1.5 py-1.5">
      <Avatar user={user} label={name} size={32} />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-semibold text-text-strong">{name}</span>
        {!email || user?.email === undefined || user.email === name ? null : (
          <span className="truncate text-xs text-text-secondary">{user.email}</span>
        )}
        {via === undefined ? null : (
          <span data-slot="account-via" className="truncate text-xs text-text-secondary">
            {via}
          </span>
        )}
        {role === undefined || role.toLocaleLowerCase() === name.toLocaleLowerCase() ? null : (
          <span className="truncate text-xs text-text-tertiary">{role}</span>
        )}
      </span>
    </div>
  );
}

function nativeName(locale: string): string {
  return upperFirst(languageName(locale)(locale));
}

function LanguageMenu(): ReactElement | null {
  const { t } = useTranslation();
  const { locale, locales, setLocale } = useUiLocale();
  if (locales.length < 2) return null;
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <HugeiconsIcon icon={LanguageSquareIcon} strokeWidth={1.5} />
        <span className="flex-1">{t(($) => $.shell.language)}</span>
        <span className="font-mono text-xs text-text-tertiary">{locale.toUpperCase()}</span>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="min-w-40">
        <DropdownMenuRadioGroup
          value={locale}
          onValueChange={(next) => {
            if (typeof next === "string") setLocale(next);
          }}
        >
          {locales.map((option) => (
            <DropdownMenuRadioItem key={option} value={option} lang={option}>
              {nativeName(option)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

export interface AccountMenuItem {
  readonly label: string;
  readonly icon?: ReactNode;
  readonly href?: string;
  readonly onSelect?: () => void;
}

export interface AccountMenuProps {
  readonly compact?: boolean;
  readonly side?: "top" | "bottom" | "right";
  readonly items?: readonly AccountMenuItem[];
  readonly className?: string;
}

const NO_ITEMS: readonly AccountMenuItem[] = [];

export function AccountMenu({
  compact,
  side: wanted,
  items = NO_ITEMS,
  className,
}: AccountMenuProps): ReactElement {
  const { state, isMobile } = useSidebar();
  const rail = compact ?? (state === "collapsed" && !isMobile);
  const side = wanted ?? (rail ? "right" : "top");
  const { t } = useTranslation();
  const { user, inApp, method, signOut } = useSession();
  const external = method.kind === "external" ? method : undefined;
  const notify = useNotify();
  const leave = (): void => {
    signOut().catch(() =>
      notify.retry(
        ($) => $.shell.signOutFailed,
        ($) => $.shell.retrySignOut,
        leave,
      ),
    );
  };
  const account = t(($) => $.shell.account);
  const name = user?.name ?? t(($) => $.appearance.title);
  const detail =
    external?.label ??
    (user?.email === name ? undefined : user?.email) ??
    (user?.role?.toLocaleLowerCase() === name.toLocaleLowerCase() ? undefined : user?.role);
  const signOutUrl = external?.signOutUrl === undefined ? undefined : safeHref(external.signOutUrl);
  const leaves = inApp || signOutUrl !== undefined;
  return (
    <RailTip rail={rail} label={name}>
      <DropdownMenu>
        <DropdownMenuTrigger
          data-slot="user-card"
          data-name-only={detail === undefined ? "" : undefined}
          className={cn(
            "group/row flex items-center text-start outline-none transition-colors duration-instant hover:bg-fill-subtle focus-visible:focus-inset data-popup-open:bg-fill",
            rail
              ? "size-8 justify-center rounded-md"
              : detail === undefined
                ? "h-8 w-full gap-2 rounded-md px-2"
                : "h-11 w-full gap-2.5 rounded-lg px-2",
            className,
          )}
        >
          <Avatar
            user={user}
            label={name}
            quiet={rail}
            size={rail || detail !== undefined ? 28 : 20}
          />
          {rail ? (
            <span className="sr-only">{`${name}, ${account}`}</span>
          ) : (
            <>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-semibold text-text-strong" title={name}>
                  {name}
                  <span className="sr-only">{`, ${account}`}</span>
                </span>
                {detail === undefined ? null : (
                  <span className="truncate text-xs text-text-secondary" title={detail}>
                    {detail}
                  </span>
                )}
              </span>
              <HugeiconsIcon
                icon={UnfoldMoreIcon}
                strokeWidth={1.5}
                className="size-3.5 shrink-0 text-text-tertiary"
              />
            </>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side={side}
          align={side === "bottom" ? "end" : side === "right" ? "end" : "start"}
          sideOffset={side === "right" ? 8 : 4}
          className="w-60"
        >
          <Identity user={user} name={name} email={rail} via={external?.label} />
          <DropdownMenuSeparator />
          {items.map((item) => {
            const href = item.href === undefined ? undefined : safeHref(item.href);
            return (
              <DropdownMenuItem
                key={item.label}
                onClick={item.onSelect}
                {...(href !== undefined && { render: <a href={href} /> })}
              >
                {item.icon}
                {item.label}
              </DropdownMenuItem>
            );
          })}
          <LanguageMenu />
          {items.length > 0 && leaves ? <DropdownMenuSeparator /> : null}
          {leaves ? (
            <DropdownMenuItem
              {...(signOutUrl === undefined
                ? { onClick: leave }
                : { render: <a href={signOutUrl} /> })}
            >
              <HugeiconsIcon icon={Logout03Icon} strokeWidth={1.5} />
              {t(($) => $.shell.signOut)}
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </RailTip>
  );
}
