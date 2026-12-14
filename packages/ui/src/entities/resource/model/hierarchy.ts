import type { Admin, AdminResource, FieldDef, ResourceDef } from "@admigo/core";
import { recordFace, relationResource } from "./presentation";

type Row = Readonly<Record<string, unknown>>;

export interface FacetRelation {
  readonly field: FieldDef;
  readonly target: AdminResource;
  readonly parent: FieldDef;
}

export interface TreeNode {
  readonly id: string;
  readonly label: string;
  readonly hueKey: string;
  readonly color: string | undefined;
  readonly depth: number;
  readonly children: readonly TreeNode[];
}

export function isHierarchical(def: ResourceDef): boolean {
  return selfParent(def) !== undefined;
}

export function selfParent(def: ResourceDef): FieldDef | undefined {
  return def.fields.find(
    (field) =>
      field.type === "relation" &&
      field.relation?.kind === "belongsTo" &&
      relationResource(field) === def.name,
  );
}

export function recordRef(value: unknown): string | undefined {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (typeof value === "object" && value !== null && "id" in value) return recordRef(value.id);
  return undefined;
}

export function facetRelation(admin: Admin, def: ResourceDef): FacetRelation | undefined {
  const candidates = def.fields.flatMap((field): FacetRelation[] => {
    if (field.type !== "relation" || field.relation?.kind !== "belongsTo") return [];
    if (relationResource(field) === def.name) return [];
    if (field.filterOps !== undefined && !field.filterOps.includes("in")) return [];
    const target = admin.findResource(relationResource(field));
    const parent = target === undefined ? undefined : selfParent(target.def);
    if (target === undefined || parent === undefined || !target.def.operations.list) return [];
    return [{ field, target, parent }];
  });
  return candidates.length === 1 ? candidates[0] : undefined;
}

export function buildTree(def: ResourceDef, rows: readonly Row[]): readonly TreeNode[] {
  const parent = selfParent(def);
  const ids = new Set(rows.map((row) => recordRef(row[def.idField])));
  const byParent = new Map<string | undefined, Row[]>();
  for (const row of rows) {
    const owner = parent === undefined ? undefined : recordRef(row[parent.name]);
    const branch = owner !== undefined && ids.has(owner) ? owner : undefined;
    byParent.set(branch, [...(byParent.get(branch) ?? []), row]);
  }
  const seen = new Set<string>();
  const nodes = (branch: string | undefined, depth: number): TreeNode[] =>
    (byParent.get(branch) ?? []).flatMap((row) => {
      const id = recordRef(row[def.idField]);
      if (id === undefined || seen.has(id)) return [];
      seen.add(id);
      const face = recordFace(def, row);
      return [
        {
          id,
          label: face.title ?? id,
          hueKey: face.hueKey,
          color: face.color,
          depth,
          children: nodes(id, depth + 1),
        },
      ];
    });
  return nodes(undefined, 0);
}

export function descendantIds(node: TreeNode): readonly string[] {
  return [node.id, ...node.children.flatMap(descendantIds)];
}

export function subtreeCounts(
  tree: readonly TreeNode[],
  direct: ReadonlyMap<string, number>,
): ReadonlyMap<string, number> {
  const totals = new Map<string, number>();
  const visit = (node: TreeNode): number => {
    const total = node.children.reduce(
      (sum, child) => sum + visit(child),
      direct.get(node.id) ?? 0,
    );
    totals.set(node.id, total);
    return total;
  };
  tree.forEach(visit);
  return totals;
}

export function matchingTree(tree: readonly TreeNode[], term: string): readonly TreeNode[] {
  const needle = term.trim().toLocaleLowerCase();
  if (needle === "") return tree;
  return tree.flatMap((node): TreeNode[] => {
    if (node.label.toLocaleLowerCase().includes(needle)) return [node];
    const children = matchingTree(node.children, needle);
    return children.length === 0 ? [] : [{ ...node, children }];
  });
}

export function findNode(tree: readonly TreeNode[], id: string): TreeNode | undefined {
  for (const node of tree) {
    if (node.id === id) return node;
    const found = findNode(node.children, id);
    if (found !== undefined) return found;
  }
  return undefined;
}

export function pathTo(tree: readonly TreeNode[], id: string): readonly TreeNode[] {
  for (const node of tree) {
    if (node.id === id) return [node];
    const below = pathTo(node.children, id);
    if (below.length > 0) return [node, ...below];
  }
  return [];
}
