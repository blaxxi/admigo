import { useTranslation } from "react-i18next";
import { useRecordFace } from "@/entities/resource";
import { useTenancy } from "@/entities/tenant";
import { useSettings } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import { useAppearance } from "@/shared/lib";
import { useSidebar } from "@/shared/ui/shadcn";
import type { NavLeaf } from "../model/nav-groups";
import { useLeafLabel, useNavigationSections } from "../model/nav-sections";
import { useShell as useShellState } from "./shell";

export interface ShellControls {
  readonly openSearch: () => void;
  readonly openShortcuts: () => void;
  readonly openAbout: () => void;
  readonly collapsed: boolean;
  readonly setCollapsed: (collapsed: boolean) => void;
  readonly section: string | undefined;
  readonly setSection: (section: string | undefined) => void;
}

export function useShell(): ShellControls {
  const { openSearch, openShortcuts, openAbout, section, setSection } = useShellState();
  const { open, setOpen } = useSidebar();
  return {
    openSearch,
    openShortcuts,
    openAbout,
    collapsed: !open,
    setCollapsed: (collapsed) => setOpen(!collapsed),
    section,
    setSection,
  };
}

export type NavigationLeafEntry =
  | { readonly kind: "resource"; readonly name: string; readonly label: string }
  | { readonly kind: "page"; readonly path: string; readonly label: string };

export interface NavigationSection {
  readonly id: string;
  readonly label: string;
  readonly resources: readonly { readonly name: string; readonly label: string }[];
  readonly pages: readonly { readonly path: string; readonly label: string }[];
  readonly entries: readonly (
    | NavigationLeafEntry
    | {
        readonly kind: "hub";
        readonly label: string;
        readonly entries: readonly NavigationLeafEntry[];
      }
  )[];
}

export function useNavigation(): readonly NavigationSection[] {
  const { t } = useTranslation();
  const label = useLabel();
  const leafLabel = useLeafLabel();
  const { groups } = useNavigationSections();
  const leafEntry = (leaf: NavLeaf): NavigationLeafEntry =>
    leaf.kind === "page"
      ? { kind: "page", path: leaf.page.path, label: leafLabel(leaf) }
      : { kind: "resource", name: leaf.def.name, label: leafLabel(leaf) };
  return groups.map((group) => ({
    id: group.id,
    label:
      group.concept === undefined
        ? (group.label ?? "")
        : t(($) => $.shell.groups[group.concept ?? "records"]),
    resources: group.items.map((def) => ({ name: def.name, label: label.resource(def) })),
    pages: (group.pages ?? []).map((page) => ({ path: page.path, label: page.label ?? page.path })),
    entries: group.entries.map((entry) =>
      entry.kind === "hub"
        ? { kind: "hub", label: entry.label, entries: entry.leaves.map(leafEntry) }
        : leafEntry(entry),
    ),
  }));
}

export interface ThemeControls {
  readonly scheme: "light" | "dark" | "system";
  readonly resolved: "light" | "dark";
  readonly switchable: boolean;
  readonly setScheme: (scheme: "light" | "dark" | "system") => void;
}

export function useTheme(): ThemeControls {
  const { scheme, resolved, switchable, setScheme } = useAppearance();
  return { scheme, resolved, switchable, setScheme };
}

export interface WorkspaceControls {
  readonly name: string;
  readonly currentId: string | undefined;
  readonly workspaces: readonly { readonly id: string; readonly name: string }[];
  readonly select: ((id: string) => void) | undefined;
}

export function useWorkspace(): WorkspaceControls {
  const { brand } = useSettings();
  const tenancy = useTenancy();
  const face = useRecordFace();
  if (tenancy === undefined)
    return { name: brand.name, currentId: undefined, workspaces: [], select: undefined };
  const def = tenancy.resource.def;
  const workspaces = (tenancy.records ?? []).map((record) => {
    const known = face(def, record);
    return { id: String(known.id), name: known.title ?? String(known.id) };
  });
  const current = workspaces.find((workspace) => workspace.id === tenancy.currentId);
  return {
    name: current?.name ?? brand.name,
    currentId: tenancy.currentId,
    workspaces,
    select: tenancy.select,
  };
}
