import type { ResourceDef, SavedView } from "@admigo/core";
import type { NavLeaf } from "./nav-groups";

type ViewRef = Pick<SavedView, "id" | "name">;

export type Crumb =
  | { readonly kind: "workspace" }
  | { readonly kind: "home" }
  | { readonly kind: "hub"; readonly label: string; readonly leaf: NavLeaf }
  | { readonly kind: "resource"; readonly def: ResourceDef; readonly label?: string }
  | { readonly kind: "view"; readonly def: ResourceDef; readonly id: string; readonly name: string }
  | {
      readonly kind: "ancestor";
      readonly def: ResourceDef;
      readonly id: string;
      readonly name: string;
    }
  | { readonly kind: "record"; readonly def: ResourceDef; readonly id: string }
  | { readonly kind: "create"; readonly def: ResourceDef }
  | { readonly kind: "edit" }
  | { readonly kind: "page"; readonly label: string; readonly to?: string; readonly key: string };

export interface CrumbParams {
  readonly resource?: ResourceDef;
  readonly view?: ViewRef;
  readonly id?: string;
  readonly mode?: "create" | "edit";
  readonly home?: boolean;
  readonly ancestors?: readonly { readonly id: string; readonly name: string }[];
  readonly pages?: readonly Crumb[];
  readonly parents?: readonly NestedParent[];
  readonly hub?: Crumb;
  readonly label?: string;
}

export interface NestedParent {
  readonly def: ResourceDef;
  readonly id: string;
  readonly name: string;
}

const PARAM = /\{([^/{}]+)\}/g;

export function nestedParents(
  defs: readonly ResourceDef[],
  def: ResourceDef,
  id: string,
): readonly { readonly def: ResourceDef; readonly id: string }[] {
  const params = [...def.path.matchAll(PARAM)];
  if (params.length === 0) return [];
  let parts: unknown;
  try {
    parts = JSON.parse(id);
  } catch {
    return [];
  }
  if (!Array.isArray(parts)) return [];
  return params.flatMap((match, index) => {
    const prefix = def.path.slice(0, match.index).replace(/\/$/, "");
    const parent = defs.find((candidate) => candidate.path === prefix);
    const value: unknown = parts[index];
    return parent === undefined || (typeof value !== "string" && typeof value !== "number")
      ? []
      : [{ def: parent, id: String(value) }];
  });
}

export interface FoldedCrumbs {
  readonly head: readonly Crumb[];
  readonly hidden: readonly Crumb[];
  readonly tail: readonly Crumb[];
}

function modeCrumb(mode: CrumbParams["mode"], def: ResourceDef): readonly Crumb[] {
  if (mode === "create") return [{ kind: "create", def }];
  if (mode === "edit") return [{ kind: "edit" }];
  return [];
}

const WORKSPACE: Crumb = { kind: "workspace" };

export function buildCrumbs({
  resource,
  view,
  id,
  mode,
  home = false,
  ancestors = [],
  pages = [],
  parents = [],
  hub,
  label,
}: CrumbParams): readonly Crumb[] {
  const lead = hub === undefined ? [] : [hub];
  if (pages.length > 0) return [WORKSPACE, ...lead, ...pages];
  if (resource === undefined) return home ? [WORKSPACE, { kind: "home" }] : [WORKSPACE];
  const own: Crumb = { kind: "resource", def: resource, ...(label === undefined ? {} : { label }) };
  if (id !== undefined) {
    const above = ancestors.map((node): Crumb => ({
      kind: "ancestor",
      def: resource,
      id: node.id,
      name: node.name,
    }));
    const nested = parents.flatMap((parent): Crumb[] => [
      { kind: "resource", def: parent.def },
      { kind: "ancestor", def: parent.def, id: parent.id, name: parent.name },
    ]);
    return [
      WORKSPACE,
      ...lead,
      ...nested,
      own,
      ...above,
      { kind: "record", def: resource, id },
      ...modeCrumb(mode, resource),
    ];
  }
  if (mode !== undefined) return [WORKSPACE, ...lead, own, ...modeCrumb(mode, resource)];
  const opened: readonly Crumb[] =
    view === undefined ? [] : [{ kind: "view", def: resource, id: view.id, name: view.name }];
  return [WORKSPACE, ...lead, own, ...opened];
}

export function crumbKey(crumb: Crumb): string {
  if (crumb.kind === "page") return `${crumb.kind}:${crumb.key}`;
  if (crumb.kind === "hub") return `${crumb.kind}:${crumb.label}`;
  if (crumb.kind === "ancestor") return `${crumb.kind}:${crumb.def.name}:${crumb.id}`;
  return crumb.kind === "resource" ? `${crumb.kind}:${crumb.def.name}` : crumb.kind;
}

const TAIL = 1;

export function foldCrumbs(crumbs: readonly Crumb[], max: number): FoldedCrumbs {
  if (crumbs.length <= max) return { head: crumbs, hidden: [], tail: [] };
  return {
    head: crumbs.slice(0, 1),
    hidden: crumbs.slice(1, -TAIL),
    tail: crumbs.slice(-TAIL),
  };
}
