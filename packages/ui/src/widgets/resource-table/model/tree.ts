import { recordRef, selfParent } from "@/entities/resource";
import type { ResourceDef } from "@admigo/core";
import type { Row } from "./columns";

export interface TreeRows {
  readonly rows: readonly Row[];
  readonly depth: ReadonlyMap<string, number>;
  readonly children: ReadonlyMap<string, number>;
}

const NONE: ReadonlySet<string> = new Set();

export function treeRows(
  def: ResourceDef,
  rows: readonly Row[],
  total: number | undefined,
  collapsed: ReadonlySet<string> = NONE,
): TreeRows | undefined {
  const parent = selfParent(def);
  if (parent === undefined || total === undefined || rows.length < total) return undefined;
  const ids = new Set(rows.map((row) => recordRef(row[def.idField])));
  const children = new Map<string | undefined, Row[]>();
  for (const row of rows) {
    const owner = recordRef(row[parent.name]);
    const branch = owner !== undefined && ids.has(owner) ? owner : undefined;
    children.set(branch, [...(children.get(branch) ?? []), row]);
  }
  const ordered: Row[] = [];
  const depth = new Map<string, number>();
  const counts = new Map<string, number>();
  const walk = (branch: string | undefined, level: number, shown: boolean): void => {
    for (const row of children.get(branch) ?? []) {
      const id = recordRef(row[def.idField]);
      if (id === undefined || depth.has(id)) continue;
      depth.set(id, level);
      counts.set(id, children.get(id)?.length ?? 0);
      if (shown) ordered.push(row);
      walk(id, level + 1, shown && !collapsed.has(id));
    }
  };
  walk(undefined, 0, true);
  for (const row of rows) {
    const id = recordRef(row[def.idField]);
    if (id !== undefined && !depth.has(id)) {
      depth.set(id, 0);
      counts.set(id, 0);
      ordered.push(row);
    }
  }
  return { rows: ordered, depth, children: counts };
}
