import type { AdapterRequestOptions, InvokeInput } from "../adapter/types.js";
import { AdminError } from "../errors.js";
import { readJsonSchemaRules } from "../forms/json-schema-rules.js";
import type { RuntimeRules } from "../forms/merge-rules.js";
import { readFieldRules } from "../forms/runtime-rules.js";
import { isRecord } from "../primitives/value.js";
import { readProperty } from "../internal/property-path.js";
import type { Id, OperationDef, RuleSource } from "../model/index.js";
import { pathParams } from "./form-validation.js";
import type { OperationRunner } from "./form-validation.js";
import { notFound } from "./not-found.js";
import { requestOptions } from "./server-validation.js";
import type { AdminForm } from "./types.js";

type RulesInput = Parameters<AdminForm["withRuntimeRules"]>[0];
type OperationSource = Extract<RuleSource, { readonly kind: "operation" }>;
type RecordSource = Extract<RuleSource, { readonly kind: "record" }>;

export type LoadRecord = (id: Id, opts?: AdapterRequestOptions) => Promise<object>;

export interface RuleLoader {
  readonly subject: string;
  readonly source: RuleSource;
  readonly operations: OperationRunner;
  readonly loadRecord?: LoadRecord;
}

function idNeeded(): AdminError {
  return new AdminError("validation", "A record id is needed to load these rules", {
    delivery: "notSent",
  });
}

function notSentUnsupported(message: string): AdminError {
  return new AdminError("unsupported", message, { delivery: "notSent" });
}

interface RulesRequest {
  readonly operation: OperationDef;
  readonly input?: InvokeInput;
}

function rulesRequest(
  source: OperationSource,
  loader: RuleLoader,
  id: Id | undefined,
): RulesRequest {
  const operation = loader.operations.lookup(source.operationId);
  if (operation === undefined) {
    throw notFound(`Operation "${source.operationId}" is not in the config`);
  }
  const params = pathParams(operation);
  const [param] = params;
  if (params.length > 1) {
    throw notSentUnsupported(`Rules operation "${operation.id}" has several path params`);
  }
  if (param !== undefined && id !== undefined) {
    return { operation, input: { path: { [param.name]: id } } };
  }
  if (param?.required === true) throw idNeeded();
  return { operation };
}

async function operationPayload(
  source: OperationSource,
  loader: RuleLoader,
  rules: RulesInput,
): Promise<unknown> {
  const { operation, input } = rulesRequest(source, loader, rules.id);
  const opts = requestOptions(rules.signal);
  const response = await loader.operations.invoke(operation.id, input, opts);
  return source.path === undefined ? response : readProperty(response, source.path);
}

async function recordOf(loader: RuleLoader, rules: RulesInput): Promise<object> {
  if (rules.record !== undefined) return rules.record;
  if (rules.id === undefined) throw idNeeded();
  if (loader.loadRecord === undefined) {
    throw notSentUnsupported(`Records cannot be loaded for "${loader.subject}"`);
  }
  return loader.loadRecord(rules.id, requestOptions(rules.signal));
}

async function recordPayload(
  source: RecordSource,
  loader: RuleLoader,
  rules: RulesInput,
): Promise<unknown> {
  const payload: unknown = readProperty(await recordOf(loader, rules), source.path);
  return payload ?? {};
}

export async function loadRuntimeRules(
  loader: RuleLoader,
  rules: RulesInput,
): Promise<RuntimeRules> {
  const { source } = loader;
  const payload =
    source.kind === "operation"
      ? await operationPayload(source, loader, rules)
      : await recordPayload(source, loader, rules);
  if (!isRecord(payload)) {
    throw new AdminError("server", "Runtime rules must be an object", { delivery: "answered" });
  }
  return source.format === "jsonSchema" ? readJsonSchemaRules(payload) : readFieldRules(payload);
}
