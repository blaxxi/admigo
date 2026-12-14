import type { AdminResource, FieldDef, Query } from "@admigo/core";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { firstPage, OPTION_LIMIT, optionsQuery } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { buildTree, descendantIds, facetRelation, findNode, pathTo } from "@/entities/resource";
import type { FacetRelation, TreeNode } from "@/entities/resource";

type Filter = Query["filters"][number];

const NUMERIC: ReadonlySet<FieldDef["type"]> = new Set(["integer", "number"]);

export interface FacetState {
  readonly owner: AdminResource["def"];
  readonly facet: FacetRelation;
  readonly tree: readonly TreeNode[];
  readonly selected: TreeNode | undefined;
  readonly path: readonly TreeNode[];
  readonly owns: (filter: Filter) => boolean;
  readonly select: (node: TreeNode | undefined) => Query;
}

function sameSet(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((item) => right.includes(item));
}

function selectedNode(tree: readonly TreeNode[], filter: Filter | undefined): TreeNode | undefined {
  if (filter === undefined) return undefined;
  if (filter.op === "eq") return findNode(tree, String(filter.value));
  if (!Array.isArray(filter.value)) return undefined;
  const ids = filter.value.map(String);
  const visit = (nodes: readonly TreeNode[]): TreeNode | undefined => {
    for (const node of nodes) {
      if (sameSet(descendantIds(node), ids)) return node;
      const found = visit(node.children);
      if (found !== undefined) return found;
    }
    return undefined;
  };
  return visit(tree);
}

function useFacetTree(
  facet: FacetRelation | undefined,
  fallback: AdminResource,
): readonly TreeNode[] | undefined {
  const target = facet?.target ?? fallback;
  const list = useQuery({ ...optionsQuery(target), enabled: facet !== undefined });
  return useMemo(() => {
    if (facet === undefined || list.data === undefined) return undefined;
    if ((list.data.total ?? 0) > OPTION_LIMIT) return undefined;
    return buildTree(target.def, list.data.items);
  }, [facet, target, list.data]);
}

export function useFacet(resource: AdminResource, query: Query): FacetState | undefined {
  const admin = useAdmin();
  const facet = useMemo(() => facetRelation(admin, resource.def), [admin, resource.def]);
  const tree = useFacetTree(facet, resource);
  if (facet === undefined || tree === undefined) return undefined;
  const name = facet.field.name;
  const owns = (filter: Filter) =>
    filter.field === name &&
    (filter.op === "in" || filter.op === "eq") &&
    selectedNode(tree, filter) !== undefined;
  const selected = selectedNode(tree, query.filters.find(owns));
  const { def: target } = facet.target;
  const idType = target.fields.find((field) => field.name === target.idField)?.type;
  const typed = (id: string) => (idType !== undefined && NUMERIC.has(idType) ? Number(id) : id);
  return {
    owner: resource.def,
    facet,
    tree,
    selected,
    path: selected === undefined ? [] : pathTo(tree, selected.id),
    owns,
    select: (node) => ({
      ...query,
      filters: [
        ...query.filters.filter(
          (filter) => !(filter.field === name && (filter.op === "in" || filter.op === "eq")),
        ),
        ...(node === undefined
          ? []
          : [{ field: name, op: "in" as const, value: descendantIds(node).map(typed) }]),
      ],
      page: firstPage(query.page),
    }),
  };
}
