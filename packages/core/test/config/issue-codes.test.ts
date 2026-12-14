import { describe, expect, it } from "vitest";
import { validateConfig } from "../../src/config/validate/index.js";
import { resolveConfig } from "../../src/config/resolve.js";
import type { ConfigIssueCode, ConfigOverrides } from "../../src/config/types.js";
import type { AdapterCapabilities } from "../../src/adapter/types.js";
import type { FieldDef, ResourceDef, SavedView } from "../../src/model/index.js";
import { MAX_RULE_DEPTH } from "../../src/rules/evaluate.js";
import type { Rule } from "../../src/model/index.js";
import { createQuery } from "../../src/query/create.js";
import { createRestAdapter, introspectOpenApi } from "../../src/openapi/index.js";
import { makeCatalog, makeField, makeOperation, makeResource } from "../factories.js";

const RESOURCE = "products";
const OTHER_RESOURCE = "orders";
const GHOST = "ghost";
const OPERATION_ID = "products.recompute";
const VIEW_ID = "cheap";
const INVALID_PATTERN = "(";
const RESERVED_NAME = "__proto__";
const INVALID_DEBOUNCE_MS = -1;
const UNKNOWN_FILTER_OP = "like";

const ID_FIELD = makeField({ name: "id", type: "integer", readOnly: true });
const TITLE_FIELD = makeField({ name: "title" });
const STATUS_FIELD = makeField({ name: "status" });
const OPERATION = makeOperation({ id: OPERATION_ID });
const NESTED_ID = "products.variants.check";
const NESTED_OPERATION = makeOperation({
  id: NESTED_ID,
  path: "/products/{product}/variants/{variant}/check",
  params: ["product", "variant"].map((name) => ({
    name,
    in: "path",
    required: true,
    field: makeField({ name, type: "integer" }),
  })),
});

const SEARCH_CAPABILITIES: AdapterCapabilities = {
  getMany: "fanout",
  bulk: "fanout",
  selectAllMatching: false,
  search: false,
  cursor: false,
  total: false,
};

type Scenario = () => readonly { readonly code: ConfigIssueCode }[];

function resourceWith(overrides: Partial<ResourceDef>): ResourceDef {
  return makeResource({
    name: RESOURCE,
    fields: [ID_FIELD, TITLE_FIELD, STATUS_FIELD],
    ...overrides,
  });
}

function issuesFor(resource: ResourceDef, overrides?: ConfigOverrides) {
  return validateConfig(makeCatalog([resource], [OPERATION]), overrides && { overrides });
}

function issuesForStatus(status: Partial<FieldDef>) {
  return issuesFor(
    resourceWith({ fields: [ID_FIELD, TITLE_FIELD, { ...STATUS_FIELD, ...status }] }),
  );
}

function issuesForTitle(title: Partial<FieldDef>) {
  return issuesFor(
    resourceWith({ fields: [ID_FIELD, STATUS_FIELD, { ...TITLE_FIELD, ...title }] }),
  );
}

function makeView(overrides: Partial<SavedView> = {}): SavedView {
  return {
    id: VIEW_ID,
    resource: RESOURCE,
    name: "Cheap",
    scope: "global",
    query: createQuery(),
    ...overrides,
  };
}

function issuesForViews(views: readonly SavedView[]) {
  return issuesFor(resourceWith({ views }));
}

function nestedRule(depth: number): Rule {
  let rule: Rule = { field: TITLE_FIELD.name, op: "empty" };
  for (let level = 1; level < depth; level += 1) rule = { not: rule };
  return rule;
}

function computeOn(
  dependsOn: readonly string[],
  sets: readonly string[],
  operationId = OPERATION_ID,
) {
  return { computeOn: { operationId, dependsOn, sets } };
}

function issuesForListParameters(names: readonly string[]) {
  const schema = { type: "object", properties: { id: { type: "integer" } } };
  const response = { description: "OK", content: { "application/json": { schema } } };
  const spec = {
    openapi: "3.1.0",
    paths: {
      "/products": {
        get: {
          parameters: names.map((name) => ({ name, in: "query", schema: { type: "string" } })),
          responses: {},
        },
      },
      "/products/{id}": { get: { responses: { "200": response } } },
    },
  };
  const generated = introspectOpenApi(spec, {
    specUrl: "https://api.example.com/openapi.json",
    baseUrl: "https://api.example.com",
  });
  const config = resolveConfig(generated);
  return validateConfig(config, { adapter: createRestAdapter(config) });
}

const SCENARIOS: Readonly<Record<ConfigIssueCode, Scenario>> = {
  "adapter.configuration": () => issuesForListParameters(["filter[name][matches]"]),
  "resource.noFields": () => issuesFor(resourceWith({ fields: [] })),
  "field.invalidMetadata": () => issuesForStatus({ type: "list" }),
  "field.crowdedSecondary": () => issuesForStatus({ secondary: "{title} • {id}" }),
  "link.unknownTarget": () => issuesForStatus({ link: { to: { resource: GHOST } } }),
  "template.unknownFilter": () => issuesForStatus({ secondary: "{title|shout}" }),
  "rule.unknownField": () => issuesForStatus({ visibleWhen: { field: GHOST, op: "empty" } }),
  "rule.invalidValue": () =>
    issuesForStatus({ visibleWhen: { field: TITLE_FIELD.name, op: "in", value: "x" } }),
  "rule.tooDeep": () => issuesForStatus({ visibleWhen: nestedRule(MAX_RULE_DEPTH + 1) }),
  "options.unknownResource": () =>
    issuesForStatus({ options: { kind: "resource", resource: GHOST, labelField: "title" } }),
  "action.unknownResource": () =>
    validateConfig(
      makeCatalog(
        [resourceWith({})],
        [OPERATION],
        [
          {
            operationId: OPERATION_ID,
            resource: GHOST,
            label: "Run",
            placement: ["detail"],
            destructive: false,
          },
        ],
      ),
    ),
  "action.unknownOperation": () =>
    validateConfig(
      makeCatalog(
        [resourceWith({})],
        [OPERATION],
        [
          {
            operationId: OPERATION_ID,
            label: "Run",
            placement: ["detail"],
            destructive: false,
            conflict: { lookup: GHOST, match: ["title"] },
          },
        ],
      ),
    ),
  "options.unknownField": () =>
    issuesForStatus({ options: { kind: "resource", resource: RESOURCE, labelField: GHOST } }),
  "options.unknownOperation": () =>
    issuesForStatus({
      options: { kind: "operation", operationId: GHOST, valueField: "id", labelField: "title" },
    }),
  "options.unknownParam": () =>
    issuesForStatus({
      options: {
        kind: "operation",
        operationId: OPERATION_ID,
        valueField: "id",
        labelField: "title",
        dependsOn: { field: TITLE_FIELD.name, param: GHOST },
      },
    }),
  "options.unknownDependency": () =>
    issuesForStatus({
      options: {
        kind: "resource",
        resource: RESOURCE,
        labelField: "title",
        dependsOn: { field: GHOST, filterField: "title" },
      },
    }),
  "field.invalidPattern": () => issuesForStatus({ constraints: { pattern: INVALID_PATTERN } }),
  "field.reservedName": () => issuesForStatus({ name: RESERVED_NAME }),
  "live.invalidDebounce": () => issuesForStatus({ live: { debounceMs: INVALID_DEBOUNCE_MS } }),
  "computeOn.unknownOperation": () => issuesForStatus(computeOn(["title"], ["status"], GHOST)),
  "computeOn.selfDependency": () => issuesForStatus(computeOn(["status"], ["title"])),
  "computeOn.unknownDependency": () => issuesForStatus(computeOn([GHOST], ["title"])),
  "computeOn.unknownTarget": () => issuesForStatus(computeOn(["title"], [GHOST])),
  "computeOn.readOnlyTarget": () => issuesForStatus(computeOn(["title"], ["id"])),
  "reactive.cycle": () => issuesForTitle(computeOn(["status"], ["status"])),
  "validation.unknownOperation": () =>
    issuesFor(resourceWith({ validation: { server: { operationId: GHOST } } })),
  "validation.unsupported": () =>
    validateConfig(makeCatalog([resourceWith({ validation: { server: "request" } })]), {
      adapter: { capabilities: () => SEARCH_CAPABILITIES },
    }),
  "validation.multiplePathParams": () =>
    validateConfig(makeCatalog([], [{ ...NESTED_OPERATION, validation: { mode: "both" } }])),
  "check.unknownOperation": () => issuesForStatus({ check: { operationId: GHOST } }),
  "check.multiplePathParams": () =>
    validateConfig(
      makeCatalog(
        [
          resourceWith({
            fields: [ID_FIELD, { ...STATUS_FIELD, check: { operationId: NESTED_ID } }],
          }),
        ],
        [NESTED_OPERATION],
      ),
    ),
  "check.unknownDependency": () =>
    issuesForStatus({ check: { operationId: OPERATION_ID, dependsOn: [GHOST] } }),
  "check.selfDependency": () =>
    issuesForStatus({ check: { operationId: OPERATION_ID, dependsOn: [STATUS_FIELD.name] } }),
  "globalSearch.unknownField": () => issuesFor(resourceWith({ globalSearch: { title: GHOST } })),
  "globalSearch.unsupported": () =>
    validateConfig(makeCatalog([resourceWith({ globalSearch: { title: "title" } })]), {
      adapter: { capabilities: () => SEARCH_CAPABILITIES },
    }),
  "bulk.invalidOperation": () => issuesFor(resourceWith({ bulk: { updateOperationId: GHOST } })),
  "writes.unknownOperation": () =>
    issuesFor(resourceWith({ writes: { create: { operation: GHOST } } })),
  "writes.unknownField": () =>
    issuesFor(
      resourceWith({
        writes: {
          transitions: [
            { field: GHOST, operation: OPERATION_ID, input: { id: "id", value: "value" } },
          ],
        },
      }),
    ),
  "view.resourceMismatch": () => issuesForViews([makeView({ resource: OTHER_RESOURCE })]),
  "view.unknownFilterField": () =>
    issuesForViews([
      makeView({ query: createQuery({ filters: [{ field: GHOST, op: "eq", value: 1 }] }) }),
    ]),
  "view.unknownFilterOperator": () =>
    issuesForViews([
      makeView({
        query: {
          ...createQuery(),
          filters: [{ field: "title", op: UNKNOWN_FILTER_OP, value: 1 }],
        } as unknown as SavedView["query"],
      }),
    ]),
  "view.invalidFilterValue": () =>
    issuesForViews([
      makeView({ query: createQuery({ filters: [{ field: "title", op: "in", value: [""] }] }) }),
    ]),
  "view.unknownSortField": () =>
    issuesForViews([makeView({ query: createQuery({ sort: [{ field: GHOST, dir: "asc" }] }) })]),
  "view.unsortableSortField": () =>
    issuesFor(
      resourceWith({
        fields: [ID_FIELD, { ...TITLE_FIELD, sortable: false }],
        views: [makeView({ query: createQuery({ sort: [{ field: "title", dir: "asc" }] }) })],
      }),
    ),
  "view.unsupportedFilterOperator": () =>
    issuesFor(
      resourceWith({
        fields: [ID_FIELD, { ...TITLE_FIELD, filterOps: [] }],
        views: [
          makeView({ query: createQuery({ filters: [{ field: "title", op: "eq", value: "a" }] }) }),
        ],
      }),
    ),
  "view.unknownColumn": () => issuesForViews([makeView({ columns: [GHOST] })]),
  "view.duplicateDefault": () =>
    issuesForViews([makeView({ isDefault: true }), makeView({ id: "other", isDefault: true })]),
  "view.duplicateId": () => issuesForViews([makeView(), makeView()]),
  "settings.unknownResource": () =>
    validateConfig(makeCatalog([resourceWith({})]), {
      settings: { "display.lists": { [GHOST]: {} } },
    }),
  "override.unknownResource": () =>
    issuesFor(resourceWith({}), { resources: { [GHOST]: { label: "Ghost" } } }),
  "resource.unknownField": () => issuesFor(resourceWith({ titleField: GHOST })),
  "resource.codeTitle": () =>
    issuesFor(
      resourceWith({
        titleField: TITLE_FIELD.name,
        fields: [ID_FIELD, STATUS_FIELD, { ...TITLE_FIELD, derive: { template: "#{id}" } }],
      }),
    ),
  "override.duplicateResource": () =>
    issuesFor(resourceWith({}), {
      resources: {
        [RESOURCE]: {
          label: "Products",
          path: "/products",
          idField: "id",
          fields: [],
          operations: resourceWith({}).operations,
        },
      },
    }),
  "override.unknownField": () =>
    issuesFor(resourceWith({}), { resources: { [RESOURCE]: { fields: { [GHOST]: {} } } } }),
  "override.unknownRelation": () =>
    issuesFor(resourceWith({}), { resources: { [RESOURCE]: { relations: { [GHOST]: {} } } } }),
  "override.hiddenInUse": () =>
    issuesFor(resourceWith({}), { resources: { [RESOURCE]: { hiddenFields: ["id"] } } }),
  "override.unknownOperation": () =>
    validateConfig(makeCatalog([resourceWith({})], [OPERATION]), {
      overrides: { operations: { [GHOST]: { hidden: true } } },
      generated: {
        version: 1,
        dataSource: { kind: "rest", baseUrl: "http://localhost:8000" },
        resources: [resourceWith({})],
        operations: [OPERATION],
      },
    }),
};

describe("config issue severity", () => {
  it("should_mark_a_resource_without_fields_as_a_warning", () => {
    const [issue] = issuesFor(resourceWith({ fields: [] }));

    expect(issue).toMatchObject({
      code: "resource.noFields",
      severity: "warning",
      path: `resources.${RESOURCE}.fields`,
    });
  });

  it("should_leave_errors_without_a_severity", () => {
    const [issue] = issuesForStatus({ type: "list" });

    expect(issue?.severity).toBeUndefined();
  });
});

describe("config issue codes", () => {
  it.each(Object.entries(SCENARIOS))(
    "should_report_%s_when_config_has_that_problem",
    (code, scenario) => {
      const issues = scenario();

      expect(issues.map((issue) => issue.code)).toEqual([code]);
    },
  );
});
