import type { AdapterRequestOptions, DataAdapter } from "../adapter/types.js";
import { once } from "es-toolkit/function";
import { isEqual } from "es-toolkit/predicate";
import type { ActionDef, FieldDef, Id, Query, ResourceDef } from "../model/index.js";
import { parseQuery, serializeQuery } from "../query/url.js";
import type { QueryUrlOptions } from "../query/url.js";
import { withoutForeignKey } from "../query/related.js";
import type { FormatIssue, FormMode } from "../forms/types.js";
import { aggregate } from "./aggregate.js";
import { conjoin } from "../query/conjoin.js";
import type { Batcher } from "./batcher.js";
import { resolveCapabilities } from "./capabilities.js";
import { createForm } from "./form.js";
import { resourceValidation } from "./form-validation.js";
import { resolvePermissions } from "./permissions.js";
import type { PermissionSource } from "./permissions.js";
import { listRelated, relatedRequest } from "./related.js";
import type { ResourceLookup } from "./related.js";
import type { OperationRunner, ValidateRequest } from "./form-validation.js";
import type { AdminForm, AdminResource } from "./types.js";
import { unsupported } from "./unsupported.js";
import { createWriteRoutes } from "./write-routes.js";
import { isWhole, wholeAggregate, wholeList } from "./whole-list.js";
import { redact } from "../internal/redact.js";
import { notFound } from "./not-found.js";
import { withDerived } from "../forms/derive.js";

type Data = Readonly<Record<string, unknown>>;

interface ResourceContext {
  readonly adapter: DataAdapter;
  readonly actions: readonly ActionDef[];
  readonly batcher: Batcher;
  readonly lookup: ResourceLookup;
  readonly operations: OperationRunner;
  readonly permissions: PermissionSource;
  readonly formatIssue?: FormatIssue;
  readonly updateInput?: readonly string[];
  readonly writeFields?: Readonly<Record<FormMode, readonly FieldDef[]>>;
}

const FORM_KEYS = [
  "transform",
  "generate",
  "messages",
  "placeholder",
  "visibleWhen",
  "disabledWhen",
  "requiredWhen",
  "constraintsWhen",
  "descriptionWhen",
  "placeholderWhen",
  "exclusiveWith",
  "requiredTogether",
  "maximumFrom",
  "minimumFrom",
  "check",
] as const satisfies readonly (keyof FieldDef)[];

function withWriteField(field: FieldDef, written: readonly FieldDef[]): FieldDef {
  const own = written.find((candidate) => candidate.name === field.name);
  if (own === undefined) return field;
  const picked = FORM_KEYS.flatMap((key) =>
    own[key] === undefined ? [] : [[key, own[key]] as const],
  );
  const copy = own.surfaces?.form;
  const merged = picked.length === 0 ? field : { ...field, ...Object.fromEntries(picked) };
  if (copy?.label === undefined && copy?.description === undefined) return merged;
  return {
    ...merged,
    surfaces: { ...merged.surfaces, form: { ...merged.surfaces?.form, ...copy } },
  };
}

function formDescribed(field: FieldDef): FieldDef {
  const description = field.surfaces?.form?.description;
  return description === undefined ? field : { ...field, description };
}

function validateRequester(adapter: DataAdapter, def: ResourceDef) {
  return async (request: ValidateRequest, opts?: AdapterRequestOptions) => {
    const validateOnly = resolveCapabilities(adapter, def).validateOnly;
    if (adapter.validate === undefined || !validateOnly) throw unsupported("validate", def.name);
    return adapter.validate(def, request, opts);
  };
}

function isSubmissionKey(field: FieldDef): boolean {
  return field.generate !== undefined && "auto" in field.generate;
}

function isAutomatic(field: FieldDef): boolean {
  return field.fixed !== undefined || isSubmissionKey(field);
}

interface Attempts {
  keys(data: Data): Data;
  settle(): void;
}

function submissionKeys(def: ResourceDef): Attempts {
  const names = def.fields.filter(isSubmissionKey).map((field) => field.name);
  let last: { readonly data: Data; readonly keys: Data } | undefined;
  return {
    keys(data) {
      if (names.length === 0) return {};
      if (last === undefined || !isEqual(last.data, data))
        last = { data, keys: Object.fromEntries(names.map((name) => [name, crypto.randomUUID()])) };
      return last.keys;
    },
    settle() {
      last = undefined;
    },
  };
}

function resourceForm(def: ResourceDef, mode: FormMode, context: ResourceContext): AdminForm {
  const { adapter, operations, formatIssue } = context;
  const validateOnly = resolveCapabilities(adapter, def).validateOnly;
  const routes = { operations, ...(validateOnly && { send: validateRequester(adapter, def) }) };
  const mapped = new Set(mode === "update" ? (context.updateInput ?? []) : []);
  return createForm({
    subject: def.name,
    fields: def.fields
      .filter(
        (field) =>
          field.absentFrom?.includes(mode) !== true &&
          !isAutomatic(field) &&
          !mapped.has(field.name),
      )
      .map((field) =>
        field.nullableIn === undefined
          ? field
          : { ...field, nullable: field.nullableIn.includes(mode) },
      )
      .map((field) => formDescribed(withWriteField(field, context.writeFields?.[mode] ?? []))),
    mode,
    validation: resourceValidation(def, mode, routes),
    operations,
    loadRecord: (id, opts) => adapter.get(def, id, opts),
    ...(formatIssue !== undefined && { formatIssue }),
  });
}

const WHOLE_QUERY: Query = {
  filters: [],
  sort: [],
  page: { kind: "offset", page: 1, perPage: 1000 },
};

interface Flight<T> {
  readonly done: Promise<T>;
  readonly stop: AbortController;
  waiting: number;
}

function shared<T>(load: (opts: AdapterRequestOptions) => Promise<T>) {
  let flight: Flight<T> | undefined;
  const start = (opts: AdapterRequestOptions): Flight<T> => {
    const stop = new AbortController();
    const started: Flight<T> = {
      stop,
      waiting: 0,
      done: load({ ...opts, signal: stop.signal }).finally(() => {
        if (flight === started) flight = undefined;
      }),
    };
    return started;
  };
  return (opts: AdapterRequestOptions = {}): Promise<T> => {
    if (opts.meta !== undefined || opts.previousData !== undefined) return load(opts);
    const current = flight ?? start(opts);
    flight = current;
    current.waiting += 1;
    const { signal } = opts;
    if (signal === undefined) return current.done;
    return new Promise<T>((resolve, reject) => {
      const leave = () => {
        reject(signal.reason);
        current.waiting -= 1;
        if (current.waiting > 0) return;
        if (flight === current) flight = undefined;
        current.stop.abort(signal.reason);
      };
      if (signal.aborted) {
        leave();
        return;
      }
      signal.addEventListener("abort", leave, { once: true });
      current.done.finally(() => signal.removeEventListener("abort", leave)).then(resolve, reject);
    });
  };
}

function served(def: ResourceDef, query: Query): Query {
  const derived = new Set(def.fields.filter((f) => f.derive !== undefined).map((f) => f.name));
  return {
    ...query,
    filters: query.filters.filter((filter) => !derived.has(filter.field)),
    sort: query.sort.filter((sort) => !derived.has(sort.field)),
  };
}

function pageKey(def: ResourceDef): QueryUrlOptions {
  const page = def.url?.page;
  return page === undefined ? {} : { pageParam: page };
}

export function createResource(def: ResourceDef, context: ResourceContext): AdminResource {
  const { adapter, actions, batcher, lookup, permissions, operations } = context;
  const writes = createWriteRoutes(adapter, def, operations);
  const forms = new Map<FormMode, AdminForm>();
  const hidden =
    (def.hiddenPaths !== undefined && def.hiddenPaths.length > 0) ||
    def.fields.some((field) => field.derive !== undefined);
  const fixed = Object.fromEntries(
    def.fields.flatMap((field) => (field.fixed === undefined ? [] : [[field.name, field.fixed]])),
  );
  const attempts = submissionKeys(def);
  const plainCreate = (data: Data, opts?: AdapterRequestOptions) => {
    if (adapter.create === undefined) throw unsupported("create", def.name);
    return adapter.create(def, data, opts);
  };
  const clean = <T>(record: T): T => withDerived(redact(record, def.hiddenPaths), def.fields);
  const rowBacked = isWhole(def) && def.operations.list && !def.operations.get;
  const wholeRows = shared((opts) => adapter.list(def, WHOLE_QUERY, opts));
  const capabilities = once(() => resolveCapabilities(adapter, def));
  const fromRows = async (id: Id, opts?: AdapterRequestOptions) => {
    const fetched = await wholeRows(opts);
    const row = fetched.items.find((item) => String(Reflect.get(item, def.idField)) === String(id));
    if (row === undefined) throw notFound(`No ${def.name} row has the id ${String(id)}`);
    return clean(row);
  };
  return {
    def: rowBacked ? { ...def, operations: { ...def.operations, get: true } } : def,
    actions,
    capabilities,
    permissions: (opts) => resolvePermissions(permissions, def, actions, opts),
    list: async (asked, opts) => {
      const filters = conjoin(asked.filters);
      if (filters === undefined) return { items: [], total: 0 };
      const query = filters === asked.filters ? asked : { ...asked, filters };
      const fetched = await adapter.list(def, isWhole(def) ? served(def, query) : query, opts);
      const cleaned = hidden ? { ...fetched, items: fetched.items.map(clean) } : fetched;
      return isWhole(def) ? wholeList(def, cleaned, query) : cleaned;
    },
    get: async (id, opts) =>
      rowBacked ? fromRows(id, opts) : clean(await adapter.get(def, id, opts)),
    load: async (id, opts) =>
      rowBacked ? fromRows(id, opts) : clean(await batcher.load(def, id, opts)),
    async create(given, opts) {
      const data = { ...given, ...fixed, ...attempts.keys(given) };
      const created = writes.routesCreate
        ? await writes.create(data, opts)
        : await plainCreate(data, opts);
      attempts.settle();
      return clean(created);
    },
    async update(id, data, opts) {
      const { update } = adapter;
      if (update === undefined) throw unsupported("update", def.name);
      return clean(await writes.update(id, data, (rest) => update(def, id, rest, opts), opts));
    },
    async delete(id, opts) {
      if (adapter.delete === undefined) throw unsupported("delete", def.name);
      return adapter.delete(def, id, opts);
    },
    async updateMany(selection, data, opts) {
      const { updateMany } = adapter;
      if (updateMany === undefined) throw unsupported("updateMany", def.name);
      return writes.updateMany(
        selection,
        data,
        (rest) => updateMany(def, selection, rest, opts),
        opts,
      );
    },
    async deleteMany(selection, opts) {
      if (adapter.deleteMany === undefined) throw unsupported("deleteMany", def.name);
      return adapter.deleteMany(def, selection, opts);
    },
    aggregate: async (request, opts) => {
      if (!isWhole(def)) return aggregate(adapter, def, capabilities(), request, opts);
      const fetched = await wholeRows(opts);
      return wholeAggregate(def, hidden ? fetched.items.map(clean) : fetched.items, request);
    },
    async related(relation, parentId, query, opts = {}) {
      const request = relatedRequest(def, { relation, parentId, query, opts }, lookup);
      const { child } = request;
      const whole = isWhole(child);
      const fetched = await listRelated(
        adapter,
        whole ? { ...request, query: served(child, query) } : request,
      );
      const paths = child.hiddenPaths;
      const derives = child.fields.some((field) => field.derive !== undefined);
      const result =
        paths === undefined && !derives
          ? fetched
          : {
              ...fetched,
              items: fetched.items.map((row) => withDerived(redact(row, paths), child.fields)),
            };
      return whole
        ? wholeList(child, result, withoutForeignKey(query, request.relation.foreignKey))
        : result;
    },
    parseQuery: (params, opts) => parseQuery(params, def, { ...pageKey(def), ...opts }),
    serializeQuery: (query, opts) => serializeQuery(query, { ...pageKey(def), ...opts }),
    form(mode) {
      const cached = forms.get(mode);
      if (cached !== undefined) return cached;
      const form = resourceForm(def, mode, context);
      forms.set(mode, form);
      return form;
    },
  };
}
