import { useCurrentUser } from "@/entities/session";
import type { AdminResource } from "@admigo/core";
import { useHotkeys } from "@tanstack/react-hotkeys";
import { useMatches, useNavigate, useParams } from "@tanstack/react-router";
import { hasStatusPage, navResources, STATUS_PATH } from "@/entities/resource";
import { useTranslation } from "react-i18next";
import { useAdmin } from "@/shared/api";
import { reachablePages, ROUTE_PATHS, useSettings } from "@/shared/config";
import type { PageNav } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import { useStoredJson, writeStoredJson } from "@/shared/lib";
import { navKeys } from "../model/nav";
import { navGroups, navSpot, topPages } from "../model/nav-groups";
import type { NavGroup, NavLeaf, NavSpot } from "../model/nav-groups";
import type { NavKeys } from "../model/nav";
import { useCurrentPlace } from "../model/use-current";

const FAVORITES_KEY = "admigo:favorites";

const COLLAPSED_KEY = "admigo:nav-collapsed";

export function parseFavorites(value: unknown): readonly string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

export function useFavorites(): {
  readonly pinned: readonly string[];
  readonly toggle: (key: string) => void;
} {
  const pinned = useStoredJson(FAVORITES_KEY, parseFavorites);
  return {
    pinned,
    toggle: (key) =>
      writeStoredJson(
        FAVORITES_KEY,
        pinned.includes(key) ? pinned.filter((item) => item !== key) : [...pinned, key],
      ),
  };
}

export function useCollapsed(): {
  readonly collapsed: readonly string[];
  readonly toggle: (name: string) => void;
} {
  const collapsed = useStoredJson(COLLAPSED_KEY, parseFavorites);
  return {
    collapsed,
    toggle: (name) =>
      writeStoredJson(
        COLLAPSED_KEY,
        collapsed.includes(name) ? collapsed.filter((item) => item !== name) : [...collapsed, name],
      ),
  };
}

function useNavHotkeys(
  resources: readonly AdminResource[],
  keys: readonly (NavKeys | undefined)[],
) {
  const navigate = useNavigate();
  useHotkeys(
    resources.flatMap((resource, index) => {
      const sequence = keys[index];
      if (sequence === undefined) return [];
      return [
        {
          hotkey: [...sequence],
          callback: () =>
            void navigate({ to: ROUTE_PATHS.list, params: { resource: resource.def.name } }),
        },
      ];
    }),
  );
}

export const GROUPS_KEY = "admigo:nav-groups-collapsed";

export function useNavigationSections(): {
  readonly groups: readonly NavGroup[];
  readonly listed: readonly AdminResource[];
  readonly pages: readonly PageNav[];
} {
  const admin = useAdmin();
  const { navigation, pages, unlisted = [] } = useSettings();
  const role = useCurrentUser()?.role;
  const { t } = useTranslation();
  const listed = navResources(admin).filter(({ def }) => !unlisted.includes(def.name));
  const shown = reachablePages(pages, role).filter((page) => !unlisted.includes(page.path));
  const status = hasStatusPage(
    admin.resources.map(({ def }) => def),
    (pages ?? []).map((page) => page.path),
  );
  return {
    groups: navGroups(
      listed.map(({ def }) => def),
      navigation,
      shown,
      role,
      {
        ...(status ? { status: { path: STATUS_PATH, label: t(($) => $.widgets.status) } } : {}),
        data: t(($) => $.widgets.data),
      },
    ),
    listed,
    pages: topPages(shown, navigation),
  };
}

export function useNavSpot(): NavSpot | undefined {
  const { groups } = useNavigationSections();
  const place = useCurrentPlace();
  const { pages = [] } = useSettings();
  const route = useMatches().at(-1)?.fullPath;
  const page =
    route === STATUS_PATH ? STATUS_PATH : pages.find((candidate) => candidate.path === route)?.path;
  return navSpot(groups, {
    ...(place.resource === undefined ? {} : { resource: place.resource }),
    ...(page === undefined ? {} : { page }),
  });
}

export function useOnLeafPage(): boolean {
  const { id } = useParams({ strict: false });
  const route = useMatches().at(-1)?.fullPath;
  const spot = useNavSpot();
  if (spot === undefined) return false;
  return spot.leaf.kind === "page" || (route === ROUTE_PATHS.list && id === undefined);
}

export function useLeafLabel(): (leaf: NavLeaf) => string {
  const label = useLabel();
  return (leaf) =>
    leaf.label ??
    (leaf.kind === "page" ? (leaf.page.label ?? leaf.page.path) : label.resource(leaf.def));
}

export function useSpotLabel(): (spot: NavSpot) => string {
  const leafLabel = useLeafLabel();
  return ({ hub, leaf }) => {
    if (hub === undefined) return leafLabel(leaf);
    if (hub.leaves.length === 1 && (leaf.label === undefined || leaf.label === hub.label))
      return hub.label;
    return `${hub.label} · ${leafLabel(leaf)}`;
  };
}

export function useNavigationHotkeys(): void {
  const { groups, listed } = useNavigationSections();
  const resources = groups.flatMap((group) =>
    group.items.flatMap((def) => listed.filter((resource) => resource.def === def)),
  );
  useNavHotkeys(resources, navKeys(resources.map(({ def }) => def.name)));
}
