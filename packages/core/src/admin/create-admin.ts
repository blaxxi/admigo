import type { ResolvedConfig } from "../config/types.js";
import type { ActionDef, OperationDef, PlainRecord, ResourceDef } from "../model/index.js";
import { createBatcher } from "./batcher.js";
import type { AdminError } from "../errors.js";
import { notFound } from "./not-found.js";
import { permissionSource } from "./permissions.js";
import { createOperationForm } from "./operation-form.js";
import { createResource } from "./resource.js";
import { globalSearch, globalSearchEntries } from "./search.js";
import type { OperationRunner } from "./form-validation.js";
import type { DataAdapter, InvokeInput } from "../adapter/types.js";
import { hasInvertedFields, invertingAdapter } from "./inverted.js";
import { isRecord } from "../primitives/value.js";
import type { Admin, AdminForm, AdminResource, CreateAdminOptions, RecordMap } from "./types.js";
import { unsupported } from "./unsupported.js";
import { withStructure } from "./structure.js";
import { hasAccessRules, scopedConfig } from "./access.js";

function actionsOf(config: ResolvedConfig, def: ResourceDef): readonly ActionDef[] {
  return config.actions.filter((action) => action.resource === def.name);
}

function writeOperation(
  config: ResolvedConfig,
  def: ResourceDef,
  mode: "create" | "update",
): OperationDef | undefined {
  const routed = def.writes?.[mode]?.operation;
  return config.operations.find((operation) =>
    routed === undefined
      ? operation.resource === def.name && operation.crud === mode
      : operation.id === routed,
  );
}

function unknownOperation(operationId: string): AdminError {
  return notFound(`Operation "${operationId}" is not in the config`);
}

const IDEMPOTENCY = /^idempotency[_-]?key$/i;

function withIdempotencyKey(
  operation: OperationDef,
  input: InvokeInput | undefined,
): InvokeInput | undefined {
  const name = operation.body?.fields.find((field) => IDEMPOTENCY.test(field.name))?.name;
  const body = input?.body;
  if (name === undefined || (isRecord(body) && body[name] !== undefined)) return input;
  return { ...input, body: { ...(isRecord(body) ? body : {}), [name]: crypto.randomUUID() } };
}

function operationRunner(config: ResolvedConfig, adapter: DataAdapter): OperationRunner {
  const operations = new Map<string, OperationDef>(config.operations.map((op) => [op.id, op]));
  return {
    invokable: adapter.invoke !== undefined,
    lookup: (operationId) => operations.get(operationId),
    async invoke(operationId, input, opts) {
      const operation = operations.get(operationId);
      if (operation === undefined) throw unknownOperation(operationId);
      if (adapter.invoke === undefined) throw unsupported("invoke", operation.id);
      return adapter.invoke(operation, withIdempotencyKey(operation, input), opts);
    },
  };
}

export function createAdmin<N extends string, O extends string>(
  config: ResolvedConfig<N, O>,
  options: CreateAdminOptions,
): Admin<Readonly<Record<N, PlainRecord>>, O>;
export function createAdmin<R extends RecordMap<R>>(
  config: ResolvedConfig,
  options: CreateAdminOptions,
): Admin<R>;
export function createAdmin(resolved: ResolvedConfig, options: CreateAdminOptions): Admin {
  const config = { ...resolved, resources: withStructure(resolved.resources) };
  const given = options.adapter as DataAdapter;
  const adapter = hasInvertedFields(config.resources) ? invertingAdapter(given) : given;
  const batcher = createBatcher(adapter, options.batch);
  const defs = new Map(config.resources.map((def) => [def.name, def]));
  const lookup = (name: string) => defs.get(name);
  const formContext = {
    operations: operationRunner(config, adapter),
    ...(options.formatIssue !== undefined && { formatIssue: options.formatIssue }),
  };
  const { operations } = formContext;
  const permissions = permissionSource(options, adapter);
  const resources = config.resources.map((def) =>
    createResource(def, {
      ...formContext,
      adapter,
      permissions,
      batcher,
      lookup,
      actions: actionsOf(config, def),
      updateInput: Object.keys(writeOperation(config, def, "update")?.input ?? {}),
      writeFields: {
        create: writeOperation(config, def, "create")?.body?.fields ?? [],
        update: writeOperation(config, def, "update")?.body?.fields ?? [],
      },
    }),
  );
  const operationForms = new Map<string, AdminForm>();
  const handles = new Map<string | undefined, AdminResource>(
    resources.map((handle) => [handle.def.name, handle]),
  );
  const searchEntries = globalSearchEntries(config);
  const views = new Map<string | undefined, Admin>();

  const admin: Admin = {
    config,
    resources,
    resource(name) {
      const handle = handles.get(name);
      if (handle === undefined) throw notFound(`Resource "${name}" is not in the config`);
      return handle;
    },
    findResource: (name) => handles.get(name),
    invoke: operations.invoke,
    operationForm(operationId, opts) {
      const actions = config.actions.filter((action) => action.operationId === operationId);
      const variant = opts?.variant;
      const action =
        (variant === undefined ? undefined : actions.find(({ label }) => label === variant)) ??
        actions[0];
      const cacheKey = JSON.stringify([operationId, action?.label ?? null]);
      const cached = operationForms.get(cacheKey);
      if (cached !== undefined) return cached;
      const operation = operations.lookup(operationId);
      if (operation === undefined) throw unknownOperation(operationId);
      const owner = operation.resource === undefined ? undefined : handles.get(operation.resource);
      const form = createOperationForm(
        operation,
        { ...formContext, ...(owner !== undefined && { loadRecord: owner.get }) },
        action,
      );
      operationForms.set(cacheKey, form);
      return form;
    },
    search: (term, opts) => globalSearch(adapter, searchEntries, term, opts),
    as(this: Admin, role) {
      if (!hasAccessRules(config)) return this;
      const cached = views.get(role);
      if (cached !== undefined) return cached;
      const view = createAdmin(scopedConfig(config, role), options);
      views.set(role, view);
      return view;
    },
  };
  return admin;
}
