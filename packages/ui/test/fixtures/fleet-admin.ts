import { createAdmin, resolveConfig } from "@admigo/core";
import type { Admin, ConfigOverrides, Query } from "@admigo/core";
import type { DataAdapter } from "@admigo/core/adapter";
import { FLEET } from "./fleet";

type Row = Readonly<Record<string, unknown>>;
export type FleetTables = Readonly<Record<string, readonly Row[]>>;

const CAPABILITIES = {
  getMany: "fanout",
  bulk: "none",
  selectAllMatching: false,
  search: false,
  cursor: false,
  total: true,
} as const;

function keep(row: Row, query: Query): boolean {
  return query.filters.every((filter) => {
    const cell = String(row[filter.field] ?? "");
    if (filter.op === "eq") return cell === String(filter.value);
    if (filter.op === "in")
      return Array.isArray(filter.value) && filter.value.map(String).includes(cell);
    if (filter.op === "gte") return cell !== "" && cell >= String(filter.value);
    if (filter.op === "lte") return cell !== "" && cell <= String(filter.value);
    if (filter.op === "lt") return cell !== "" && cell < String(filter.value);
    return true;
  });
}

function ordered(rows: readonly Row[], query: Query): readonly Row[] {
  const [first] = query.sort;
  if (first === undefined) return rows;
  const sign = first.dir === "asc" ? 1 : -1;
  return [...rows].sort(
    (a, b) => sign * String(a[first.field] ?? "").localeCompare(String(b[first.field] ?? "")),
  );
}

export function fleetAdmin(
  tables: FleetTables,
  overrides: ConfigOverrides = {},
  paging: { readonly cursor: boolean; readonly total: boolean } = CAPABILITIES,
): Admin {
  const config = resolveConfig(
    { version: 1, dataSource: { kind: "memory", baseUrl: "memory:" }, resources: FLEET },
    overrides,
  );
  const adapter: DataAdapter = {
    capabilities: () => ({ ...CAPABILITIES, ...paging }),
    list: async (def, query) => {
      const rows = ordered(
        (tables[def.name] ?? []).filter((row) => keep(row, query)),
        query,
      );
      const page = query.page.kind === "offset" ? query.page : { page: 1, perPage: rows.length };
      const start = (page.page - 1) * page.perPage;
      return { items: rows.slice(start, start + page.perPage), total: rows.length };
    },
    update: async (def, id, data) => {
      const row = (tables[def.name] ?? []).find(
        (candidate) => String(candidate["id"]) === String(id),
      );
      return { ...row, ...data };
    },
    get: async (def, id) => {
      const row = (tables[def.name] ?? []).find(
        (candidate) => String(candidate["id"]) === String(id),
      );
      if (row === undefined) throw new Error(`No ${def.name} ${String(id)}.`);
      return row;
    },
  };
  return createAdmin(config, { adapter });
}
