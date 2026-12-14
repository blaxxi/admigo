import { describe, expect, it } from "vitest";
import spec from "../fixtures/teamflow.postgrest.json" with { type: "json" };
import { introspectPostgrest } from "../../src/postgrest/introspect.js";
import { resolveConfig } from "../../src/config/resolve.js";

const baseUrl = "https://teamflow.test";

describe("PostgREST introspection", () => {
  it("should_infer_resources_and_rpc_arguments_when_teamflow_is_described", () => {
    const result = introspectPostgrest(spec, { baseUrl });
    expect(result.config.resources).toHaveLength(12);
    const tasks = result.config.resources.find((r) => r.name === "tasks")!;
    expect(tasks).toMatchObject({ idField: "id", path: "/tasks", origin: "openapi" });
    expect(tasks.fields.find((f) => f.name === "estimate")).toMatchObject({
      type: "number",
      nullable: true,
    });
    expect(tasks.fields.find((f) => f.name === "created_at")).toMatchObject({
      type: "datetime",
      readOnly: true,
    });
    expect(tasks.fields.find((f) => f.name === "id")).not.toHaveProperty("default");
    expect(result.resources["memberships"]?.primaryKey).toEqual(["organization_id", "user_id"]);
    expect(result.config.resources.find((r) => r.name === "memberships")?.idField).toBe(
      "_postgrestId",
    );
    expect(result.config.operations.map((op) => op.id)).toEqual([
      "accept_invitation",
      "bulk_move_tasks",
      "create_invitation",
      "my_permissions",
      "organization_usage",
      "transition_task_status",
      "usage_aggregates",
    ]);
    const rpc = result.config.operations.find((op) => op.id === "transition_task_status")!;
    expect(rpc).toMatchObject({
      method: "post",
      path: "/rpc/transition_task_status",
      scope: "other",
    });
    expect(rpc.body?.fields.find((f) => f.name === "p_expected_status")?.required).toBe(false);
    expect(rpc.body?.fields.find((f) => f.name === "p_task_id")?.required).toBe(true);
    expect(resolveConfig(result.config).resources).toHaveLength(12);
  });

  it("should_list_resources_and_operations_by_name_when_the_server_orders_its_maps_differently", () => {
    const reversed = (map: object) => Object.fromEntries(Object.entries(map).reverse());
    const shuffled = {
      ...spec,
      paths: reversed(spec.paths),
      definitions: reversed(spec.definitions),
      parameters: reversed(spec.parameters),
    };

    const original = introspectPostgrest(spec, { baseUrl });
    const reordered = introspectPostgrest(shuffled, { baseUrl });

    const names = original.config.resources.map((r) => r.name);
    expect(names).toEqual(names.toSorted((a, b) => a.localeCompare(b)));
    const ids = original.config.operations.map((op) => op.id);
    expect(ids).toEqual(ids.toSorted((a, b) => a.localeCompare(b)));
    expect(reordered).toEqual(original);
  });

  it("should_infer_only_annotated_relations_when_composite_foreign_keys_are_missing", () => {
    const result = introspectPostgrest(spec, { baseUrl });
    const invitations = result.config.resources.find((r) => r.name === "invitations")!;
    expect(invitations.fields.find((f) => f.name === "organization_id")?.relation).toEqual({
      kind: "belongsTo",
      resource: "organizations",
      embedding: "id",
    });
    expect(
      result.config.resources.find((r) => r.name === "organizations")?.relations,
    ).toContainEqual(expect.objectContaining({ resource: "profiles", kind: "manyToMany" }));
    expect(result.issues).toContainEqual(
      expect.objectContaining({
        code: "adapter.configuration",
        resource: "tasks",
        field: "project_id",
      }),
    );
    expect(result.issues).toContainEqual(
      expect.objectContaining({ resource: "tasks", field: "status" }),
    );
    expect(result.issues).toContainEqual(
      expect.objectContaining({ resource: "profiles", field: "socials" }),
    );
  });

  it("should_infer_task_labels_when_composite_foreign_keys_are_configured", () => {
    const result = introspectPostgrest(spec, {
      baseUrl,
      resources: {
        task_labels: {
          foreignKeys: [
            {
              columns: ["organization_id", "task_id"],
              resource: "tasks",
              referencedColumns: ["organization_id", "id"],
            },
            {
              columns: ["organization_id", "label_id"],
              resource: "labels",
              referencedColumns: ["organization_id", "id"],
            },
          ],
        },
      },
    });
    expect(result.config.resources.find((r) => r.name === "tasks")?.relations).toContainEqual(
      expect.objectContaining({ resource: "labels", kind: "manyToMany" }),
    );
  });

  it("should_infer_structured_fields_when_shapes_are_described", () => {
    const result = introspectPostgrest(
      {
        swagger: "2.0",
        paths: { "/report": { get: {} } },
        definitions: {
          report: {
            type: "object",
            required: ["key"],
            properties: {
              key: { type: "string", format: "uuid", description: "<pk/>" },
              state: { type: "string", format: "task_status", enum: ["todo", "done"] },
              details: {
                type: "object",
                format: "jsonb",
                properties: { amount: { type: "number", format: "numeric" } },
              },
              entries: {
                type: "array",
                format: "jsonb",
                items: { type: "object", properties: { name: { type: "string" } } },
              },
              phones: { type: "array", format: "text[]", items: { type: "string" } },
            },
          },
        },
      },
      { baseUrl },
    );
    const r = result.config.resources[0]!;
    expect(r.operations).toEqual({
      list: true,
      get: true,
      create: false,
      update: false,
      delete: false,
    });
    expect(r.fields.find((f) => f.name === "state")).toMatchObject({
      type: "enum",
      enumValues: ["todo", "done"],
    });
    expect(result.issues.some((i) => i.field === "state" && /transition/i.test(i.message))).toBe(
      true,
    );
    expect(r.fields.find((f) => f.name === "details")).toMatchObject({
      type: "object",
      sortable: false,
      fields: [{ name: "amount", type: "number" }],
    });
    expect(r.fields.find((f) => f.name === "entries")).toMatchObject({
      type: "list",
      items: { type: "object", fields: [{ name: "name" }] },
    });
    expect(r.fields.find((f) => f.name === "phones")?.filterOps).toEqual([
      "eq",
      "neq",
      "contains",
      "isNull",
    ]);
  });

  it("should_report_missing_keys_when_member_operations_cannot_be_inferred", () => {
    const result = introspectPostgrest(
      {
        swagger: "2.0",
        paths: { "/report": { get: {} } },
        definitions: { report: { properties: { value: { type: "string" } } } },
      },
      { baseUrl },
    );
    expect(result.config.resources[0]?.operations.get).toBe(false);
    expect(result.issues.some((i) => /primary key/i.test(i.message))).toBe(true);
    expect(() => introspectPostgrest({}, { baseUrl })).toThrow();
  });
});

it("should_reject_alternate_key_joins_when_referenced_columns_are_not_primary_keys", () => {
  const result = introspectPostgrest(
    {
      swagger: "2.0",
      paths: { "/parents": { get: {} }, "/children": { get: {} } },
      definitions: {
        parents: {
          properties: { code: { type: "string", description: "<pk/>" }, alias: { type: "string" } },
        },
        children: {
          properties: {
            id: { type: "integer", description: "<pk/>" },
            parent_code: { type: "string", description: "<fk table='parents' column='code'/>" },
            parent_alias: { type: "string", description: "<fk table='parents' column='alias'/>" },
          },
        },
      },
    },
    { baseUrl },
  );
  const children = result.config.resources.find((r) => r.name === "children")!;
  expect(children.fields.find((f) => f.name === "parent_code")?.relation).toMatchObject({
    resource: "parents",
    embedding: "id",
  });
  expect(children.fields.find((f) => f.name === "parent_alias")?.relation).toBeUndefined();
  expect(result.config.resources.find((r) => r.name === "parents")?.relations).toHaveLength(1);
  expect(result.issues.some((i) => i.field === "parent_alias")).toBe(true);
});

it("should_preserve_serializable_keys_and_formats_when_config_is_resolved", () => {
  const inferred = introspectPostgrest(spec, { baseUrl });
  const config = resolveConfig(JSON.parse(JSON.stringify(inferred.config)));
  expect(config.resources.find((r) => r.name === "task_labels")?.key).toEqual([
    "task_id",
    "label_id",
  ]);
  expect(
    config.resources.find((r) => r.name === "tasks")?.fields.find((f) => f.name === "id"),
  ).toMatchObject({ format: "uuid" });
  expect(
    config.resources.find((r) => r.name === "profiles")?.fields.find((f) => f.name === "socials"),
  ).toMatchObject({ format: "jsonb" });
});

it("should_preserve_shaped_json_formats_when_fields_have_object_or_array_shapes", () => {
  const result = introspectPostgrest(
    {
      swagger: "2.0",
      paths: { "/reports": { get: {} } },
      definitions: {
        reports: {
          properties: {
            id: { type: "integer", description: "<pk/>" },
            details: { type: "object", format: "jsonb", properties: { title: { type: "string" } } },
            entries: { type: "array", format: "json", items: { type: "string" } },
          },
        },
      },
    },
    { baseUrl },
  );
  const resource = resolveConfig(result.config).resources[0]!;
  expect(resource.fields.find((f) => f.name === "details")).toMatchObject({
    type: "object",
    format: "jsonb",
  });
  expect(resource.fields.find((f) => f.name === "entries")).toMatchObject({
    type: "list",
    format: "json",
  });
});

it("should_keep_due_timestamps_editable_when_a_function_default_is_present", () => {
  const result = introspectPostgrest(
    {
      swagger: "2.0",
      paths: { "/events": { get: {} } },
      definitions: {
        events: {
          properties: {
            id: {
              type: "string",
              format: "uuid",
              description: "<pk/>",
              default: "gen_random_uuid()",
            },
            due_at: { type: "string", format: "timestamp with time zone", default: "now()" },
            updated_at: { type: "string", format: "timestamp with time zone", default: "now()" },
          },
        },
      },
    },
    { baseUrl },
  );
  const fields = result.config.resources[0]!.fields;
  expect(fields.find((f) => f.name === "due_at")?.readOnly).toBe(false);
  expect(fields.find((f) => f.name === "updated_at")?.readOnly).toBe(true);
  expect(fields.find((f) => f.name === "id")?.readOnly).toBe(true);
});

it.each(["inet", "interval", "time", "tsvector", "custom_type"])(
  "should_omit_pattern_and_ordering_claims_when_format_is_%s",
  (format) => {
    const result = introspectPostgrest(
      {
        swagger: "2.0",
        paths: { "/items": { get: {} } },
        definitions: {
          items: {
            properties: {
              id: { type: "integer", description: "<pk/>" },
              value: { type: "string", format },
            },
          },
        },
      },
      { baseUrl },
    );
    expect(result.config.resources[0]!.fields.find((f) => f.name === "value")).toMatchObject({
      sortable: false,
      filterOps: ["eq", "neq", "in", "isNull"],
    });
  },
);

it("should_emit_one_composite_parent_issue_when_multiple_foreign_keys_reference_it", () => {
  const result = introspectPostgrest(spec, {
    baseUrl,
    resources: {
      tasks: {
        foreignKeys: [
          {
            columns: ["organization_id", "assignee_id"],
            resource: "memberships",
            referencedColumns: ["organization_id", "user_id"],
          },
        ],
      },
      projects: {
        foreignKeys: [
          {
            columns: ["organization_id", "lead_id"],
            resource: "memberships",
            referencedColumns: ["organization_id", "user_id"],
          },
        ],
      },
    },
  });
  expect(
    result.issues.filter(
      (i) => i.resource === "memberships" && /Reverse relations/.test(i.message),
    ),
  ).toHaveLength(1);
});

it("should_omit_lifecycle_issues_when_status_fields_are_rpc_arguments", () => {
  const result = introspectPostgrest(spec, { baseUrl });
  expect(
    result.issues.filter(
      (i) =>
        ["transition_task_status", "bulk_move_tasks"].includes(i.resource) &&
        /[Ll]ifecycle|transitions/.test(i.message),
    ),
  ).toEqual([]);
});

it("should_preserve_manual_keys_when_a_resource_is_added_in_overrides", () => {
  const inferred = introspectPostgrest(spec, { baseUrl });
  const resource = inferred.config.resources.find((r) => r.name === "task_labels")!;
  const config = resolveConfig(inferred.config, {
    resources: {
      custom_labels: {
        label: resource.label,
        path: "/custom_labels",
        idField: "_postgrestId",
        fields: resource.fields,
        operations: resource.operations,
        key: ["task_id", "label_id"],
      },
    },
  });
  expect(config.resources.find((r) => r.name === "custom_labels")?.key).toEqual([
    "task_id",
    "label_id",
  ]);
});
