import type { AdapterRequestOptions, DataAdapter } from "../adapter/types.js";
import { AdminError } from "../errors.js";
import { isRecord } from "../primitives/value.js";
import type {
  BulkFailure,
  BulkResult,
  BulkSelection,
  Id,
  PlainRecord,
  ResourceDef,
  TransitionRoute,
} from "../model/index.js";
import type { OperationRunner } from "./form-validation.js";
import { shownRecord, storedData } from "./inverted.js";
import { mergeBulk } from "../internal/merge-bulk.js";

type Data = Readonly<Record<string, unknown>>;
type Bulk = NonNullable<TransitionRoute["bulk"]>;

function createInput(data: Data, input: Readonly<Record<string, string>> | undefined): Data {
  if (input === undefined) return data;
  return Object.fromEntries(
    Object.entries(input)
      .filter(([field]) => Object.hasOwn(data, field))
      .map(([field, name]) => [name, data[field]]),
  );
}

function record(answer: unknown): PlainRecord {
  const row = Array.isArray(answer) ? answer[0] : answer;
  if (!isRecord(row)) {
    throw new AdminError("server", "The operation did not answer with a record", {
      delivery: "answered",
    });
  }
  return row;
}

function split(def: ResourceDef, data: Data) {
  const routes = (def.writes?.transitions ?? []).filter((route) =>
    Object.hasOwn(data, route.field),
  );
  const routed = new Set(routes.map((route) => route.field));
  const rest = Object.fromEntries(Object.entries(data).filter(([name]) => !routed.has(name)));
  return { routes, rest, plain: Object.keys(rest).length > 0 };
}

function failure(id: Id, error: unknown): BulkFailure {
  return {
    id,
    error:
      error instanceof AdminError
        ? error
        : new AdminError("server", "The operation failed", { cause: error, delivery: "sent" }),
  };
}

export function createWriteRoutes(
  adapter: DataAdapter,
  def: ResourceDef,
  operations: OperationRunner,
) {
  async function groupsOf(
    field: string,
    ids: readonly Id[],
    value: unknown,
    opts?: AdapterRequestOptions,
  ): Promise<Map<unknown, Id[]>> {
    const groups = new Map<unknown, Id[]>();
    const records = adapter.getMany
      ? (await adapter.getMany(def, ids, opts)).records
      : await Promise.all(ids.map((id) => adapter.get(def, id, opts)));
    for (const row of records) {
      const id = row[def.idField];
      const from = row[field];
      if ((typeof id !== "string" && typeof id !== "number") || from === value) continue;
      groups.set(from, [...(groups.get(from) ?? []), id]);
    }
    return groups;
  }

  async function move(
    field: string,
    bulk: Bulk,
    ids: readonly Id[],
    value: unknown,
    opts?: AdapterRequestOptions,
  ): Promise<BulkResult> {
    const groups =
      bulk.input.from === undefined
        ? new Map<unknown, Id[]>([[undefined, [...ids]]])
        : await groupsOf(field, ids, value, opts);
    const results: BulkResult[] = [];
    for (const [from, group] of groups) {
      const stored = storedData(def, { [field]: value });
      const body = {
        [bulk.input.ids]: group,
        ...(bulk.input.from === undefined
          ? {}
          : { [bulk.input.from]: storedData(def, { [field]: from })[field] }),
        [bulk.input.value]: stored[field],
      };
      try {
        await operations.invoke(bulk.operation, { body }, opts);
        results.push({ succeeded: group, failed: [], unconfirmed: [] });
      } catch (error) {
        results.push({
          succeeded: [],
          failed: group.map((id) => failure(id, error)),
          unconfirmed: [],
        });
      }
    }
    return mergeBulk(results);
  }

  return {
    routesCreate: def.writes?.create !== undefined,
    async create(data: Data, opts?: AdapterRequestOptions): Promise<PlainRecord> {
      const route = def.writes?.create;
      if (route === undefined) throw new AdminError("unsupported", "No create route");
      const body = createInput(storedData(def, data), route.input);
      return shownRecord(def, record(await operations.invoke(route.operation, { body }, opts)));
    },
    async update(
      id: Id,
      data: Data,
      plain: (rest: Data) => Promise<PlainRecord>,
      opts?: AdapterRequestOptions,
    ): Promise<PlainRecord> {
      const { routes, rest, plain: hasRest } = split(def, data);
      if (routes.length === 0) return plain(data);
      let moved: PlainRecord = {};
      for (const route of routes) {
        const value = storedData(def, { [route.field]: data[route.field] })[route.field];
        const body = { [route.input.id]: id, [route.input.value]: value };
        moved = shownRecord(def, record(await operations.invoke(route.operation, { body }, opts)));
      }
      return hasRest ? plain(rest) : moved;
    },
    async updateMany(
      selection: BulkSelection,
      data: Data,
      plain: (rest: Data) => Promise<BulkResult>,
      opts?: AdapterRequestOptions,
    ): Promise<BulkResult> {
      const { routes, rest, plain: hasRest } = split(def, data);
      const bulk = routes.flatMap((route) =>
        route.bulk === undefined ? [] : [{ field: route.field, bulk: route.bulk }],
      );
      if (selection.kind !== "ids" || bulk.length !== routes.length || routes.length === 0)
        return plain(data);
      const moved = mergeBulk(
        await Promise.all(
          bulk.map(({ field, bulk: target }) =>
            move(field, target, selection.ids, data[field], opts),
          ),
        ),
      );
      return hasRest ? mergeBulk([moved, await plain(rest)]) : moved;
    },
  };
}
