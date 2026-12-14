import { describe, expect, it } from "vitest";
import { AdminError, resolveConfig, validateConfig } from "../../src/index.js";
import type { ConfigOverrides } from "../../src/index.js";
import type { AdapterCapabilities } from "../../src/adapter/index.js";
import type { FieldDef, ResourceDef } from "../../src/model/index.js";
import {
  makeCatalog,
  makeField,
  makeGenerated,
  makeOperation,
  makeResource,
} from "../factories.js";

const RESOURCE = "products";
const EMAIL_CHECK_ID = "products.checkEmail";
const RULES_OPERATION_ID = "products.rules";
const VALIDATE_OPERATION_ID = "products.validate";
const REFUND_OPERATION_ID = "orders.refund";
const GHOST = "ghost";
const PRECOGNITION = "precognition";
const DEBOUNCE_MS = 300;
const CAPABILITIES: AdapterCapabilities = {
  getMany: "fanout",
  bulk: "none",
  selectAllMatching: false,
  search: false,
  cursor: false,
  total: false,
};

const NESTED_OPERATION_ID = "products.variants.validate";
const NESTED_PARAMS = ["product", "variant"];

const EMAIL_FIELD = makeField({ name: "email" });
const NAME_FIELD = makeField({ name: "name" });
const EMAIL_CHECK = makeOperation({ id: EMAIL_CHECK_ID, path: "/products/check-email" });
const RULES_OPERATION = makeOperation({ id: RULES_OPERATION_ID, method: "get" });
const VALIDATE_OPERATION = makeOperation({ id: VALIDATE_OPERATION_ID });
const REFUND_OPERATION = makeOperation({ id: REFUND_OPERATION_ID, resource: "orders" });
const NESTED_OPERATION = makeOperation({
  id: NESTED_OPERATION_ID,
  path: "/products/{product}/variants/{variant}/validate",
  scope: "member",
  params: NESTED_PARAMS.map((name) => ({
    name,
    in: "path",
    required: true,
    field: makeField({ name, type: "integer" }),
  })),
});

const VALIDATION: ResourceDef["validation"] = {
  mode: "both",
  live: { debounceMs: DEBOUNCE_MS },
  server: "request",
  rules: { kind: "record", path: "meta.rules", format: "fields" },
  create: { mode: "client" },
  update: { mode: "server" },
};

function generated() {
  return makeGenerated({
    resources: [makeResource({ name: RESOURCE, fields: [EMAIL_FIELD, NAME_FIELD] })],
    operations: [EMAIL_CHECK, RULES_OPERATION, VALIDATE_OPERATION, REFUND_OPERATION],
  });
}

function resolved(overrides: ConfigOverrides) {
  return resolveConfig(generated(), overrides);
}

function catalogWith(resource: Partial<ResourceDef>) {
  return makeCatalog(
    [makeResource({ name: RESOURCE, fields: [EMAIL_FIELD, NAME_FIELD], ...resource })],
    [EMAIL_CHECK, RULES_OPERATION, NESTED_OPERATION],
  );
}

function issuesFor(resource: Partial<ResourceDef>) {
  return validateConfig(catalogWith(resource));
}

function issuesForEmail(email: Partial<FieldDef>) {
  return issuesFor({ fields: [{ ...EMAIL_FIELD, ...email }, NAME_FIELD] });
}

describe("validation settings in config", () => {
  it("should_parse_validation_settings_when_override_declares_them", () => {
    const config = resolved({ resources: { [RESOURCE]: { validation: VALIDATION } } });

    expect(config.resources[0]?.validation).toEqual(VALIDATION);
  });

  it("should_replace_validation_whole_when_override_declares_it", () => {
    const base = makeGenerated({
      resources: [makeResource({ name: RESOURCE, validation: VALIDATION })],
    });

    const config = resolveConfig(base, {
      resources: { [RESOURCE]: { validation: { mode: "client" } } },
    });

    expect(config.resources[0]?.validation).toEqual({ mode: "client" });
  });

  it("should_reject_unknown_key_when_validation_is_strict", () => {
    const overrides = { resources: { [RESOURCE]: { validation: { mode: "both", eager: true } } } };

    expect(() => resolveConfig(generated(), overrides)).toThrow(AdminError);
    expect(() => resolveConfig(generated(), overrides)).toThrow(/eager/);
  });

  it.each(["meta.rules[", "meta.rules[x]", "meta[0]x"])(
    "should_reject_rules_path_when_it_is_malformed (%s)",
    (path) => {
      const overrides = {
        resources: {
          [RESOURCE]: { validation: { rules: { kind: "record", path, format: "fields" } } },
        },
      };

      expect(() => resolveConfig(generated(), overrides)).toThrow(AdminError);
      expect(() => resolveConfig(generated(), overrides)).toThrow(/validation\.rules\.path/);
    },
  );

  it("should_reject_unknown_mode_when_validation_mode_is_invalid", () => {
    const overrides = { resources: { [RESOURCE]: { validation: { mode: "eventually" } } } };

    expect(() => resolveConfig(generated(), overrides)).toThrow(/validation\.mode/);
  });

  it("should_copy_operation_validation_when_override_targets_operation", () => {
    const validation = {
      mode: "server",
      server: { operationId: VALIDATE_OPERATION_ID },
      rules: { kind: "operation", operationId: RULES_OPERATION_ID, format: "jsonSchema" },
    } as const;

    const config = resolved({ operations: { [REFUND_OPERATION_ID]: { validation } } });

    const refund = config.operations.find((o) => o.id === REFUND_OPERATION_ID);
    expect(refund?.validation).toEqual(validation);
  });

  it("should_reject_request_route_when_operation_validation_declares_it", () => {
    const overrides = {
      operations: { [REFUND_OPERATION_ID]: { validation: { server: "request" } } },
    };

    expect(() => resolveConfig(generated(), overrides)).toThrow(/validation\.server/);
  });

  it("should_apply_field_check_when_override_declares_it", () => {
    const check = { operationId: EMAIL_CHECK_ID, param: "value", dependsOn: ["name"] };

    const config = resolved({ resources: { [RESOURCE]: { fields: { email: { check } } } } });

    expect(config.resources[0]?.fields[0]?.check).toEqual(check);
  });

  it("should_report_migration_when_validate_only_is_in_config", () => {
    expect(() =>
      resolved({ dataSource: { validateOnly: PRECOGNITION } } as unknown as ConfigOverrides),
    ).toThrow(/RestAdapterOptions/);
  });

  it("should_omit_validate_only_when_data_source_declares_none", () => {
    const config = resolved({});

    expect(config.dataSource).not.toHaveProperty("validateOnly");
  });

  it("should_keep_validation_when_resource_is_manual", () => {
    const { name, ...entry } = makeResource({ validation: VALIDATION });

    const config = resolveConfig(makeGenerated({ resources: [] }), {
      resources: { [name]: entry },
    });

    expect(config.resources[0]?.validation).toEqual(VALIDATION);
  });
});

describe("validation settings in validateConfig", () => {
  it("should_report_unknown_operation_when_rules_source_names_missing_operation", () => {
    const issues = issuesFor({
      validation: { rules: { kind: "operation", operationId: GHOST, format: "fields" } },
    });

    expect(issues).toEqual([
      {
        code: "validation.unknownOperation",
        resource: RESOURCE,
        field: "",
        path: `resources.${RESOURCE}.validation.rules.operationId`,
        message: `Validation references unknown operation "${GHOST}"`,
      },
    ]);
  });

  it("should_report_unknown_operation_when_server_route_names_missing_operation", () => {
    const issues = issuesFor({ validation: { server: { operationId: GHOST } } });

    expect(issues.map((i) => i.path)).toEqual([
      `resources.${RESOURCE}.validation.server.operationId`,
    ]);
  });

  it("should_report_unknown_operation_when_operation_validation_names_missing_operation", () => {
    const operation = makeOperation({
      id: REFUND_OPERATION_ID,
      resource: "orders",
      validation: { server: { operationId: GHOST } },
    });

    const issues = validateConfig(makeCatalog([], [operation]));

    expect(issues).toEqual([
      {
        code: "validation.unknownOperation",
        resource: "orders",
        field: "",
        path: `operations.${REFUND_OPERATION_ID}.validation.server.operationId`,
        message: `Validation references unknown operation "${GHOST}"`,
      },
    ]);
  });

  it("should_report_nothing_when_validation_references_known_operations", () => {
    const issues = issuesFor({
      validation: {
        server: { operationId: EMAIL_CHECK_ID },
        rules: { kind: "operation", operationId: RULES_OPERATION_ID, format: "jsonSchema" },
      },
    });

    expect(issues).toEqual([]);
  });

  it("should_report_unsupported_when_request_validation_meets_adapter_without_validate_only", () => {
    const issues = validateConfig(catalogWith({ validation: { server: "request" } }), {
      adapter: { capabilities: () => CAPABILITIES },
    });

    expect(issues).toEqual([
      {
        code: "validation.unsupported",
        resource: RESOURCE,
        field: "",
        path: `resources.${RESOURCE}.validation.server`,
        message: `Request validation needs an adapter with validateOnly for "${RESOURCE}"`,
      },
    ]);
  });

  it("should_report_nothing_when_request_validation_meets_validate_only_adapter", () => {
    const capabilities = { ...CAPABILITIES, validateOnly: true };

    const issues = validateConfig(catalogWith({ validation: { server: "request" } }), {
      adapter: { capabilities: () => capabilities },
    });

    expect(issues).toEqual([]);
  });

  it("should_report_nothing_when_request_validation_is_implicit", () => {
    const issues = validateConfig(catalogWith({ validation: { mode: "both" } }), {
      adapter: { capabilities: () => CAPABILITIES },
    });

    expect(issues).toEqual([]);
  });

  it("should_report_invalid_debounce_when_validation_live_is_out_of_range", () => {
    const issues = issuesFor({ validation: { live: { debounceMs: -1 } } });

    expect(issues.map((i) => [i.code, i.path])).toEqual([
      ["live.invalidDebounce", `resources.${RESOURCE}.validation.live.debounceMs`],
    ]);
  });

  it("should_report_unknown_operation_when_check_names_missing_operation", () => {
    const issues = issuesForEmail({ check: { operationId: GHOST } });

    expect(issues).toEqual([
      {
        code: "check.unknownOperation",
        resource: RESOURCE,
        field: EMAIL_FIELD.name,
        path: `resources.${RESOURCE}.fields.${EMAIL_FIELD.name}.check.operationId`,
        message: `Check references unknown operation "${GHOST}"`,
      },
    ]);
  });

  it("should_report_unknown_dependency_when_check_depends_on_missing_field", () => {
    const issues = issuesForEmail({ check: { operationId: EMAIL_CHECK_ID, dependsOn: [GHOST] } });

    expect(issues).toEqual([
      {
        code: "check.unknownDependency",
        resource: RESOURCE,
        field: EMAIL_FIELD.name,
        path: `resources.${RESOURCE}.fields.${EMAIL_FIELD.name}.check.dependsOn`,
        message: `Check dependsOn references unknown field "${GHOST}"`,
      },
    ]);
  });

  it("should_report_self_dependency_when_check_depends_on_its_field", () => {
    const issues = issuesForEmail({
      check: { operationId: EMAIL_CHECK_ID, dependsOn: [EMAIL_FIELD.name] },
    });

    expect(issues).toEqual([
      {
        code: "check.selfDependency",
        resource: RESOURCE,
        field: EMAIL_FIELD.name,
        path: `resources.${RESOURCE}.fields.${EMAIL_FIELD.name}.check.dependsOn`,
        message: `Check dependsOn lists the field itself "${EMAIL_FIELD.name}"`,
      },
    ]);
  });

  it("should_report_multiple_path_params_when_server_route_operation_has_several", () => {
    const issues = issuesFor({
      validation: {
        server: { operationId: NESTED_OPERATION_ID },
        rules: { kind: "operation", operationId: NESTED_OPERATION_ID, format: "fields" },
      },
    });

    expect(issues.map((i) => [i.code, i.path])).toEqual([
      ["validation.multiplePathParams", `resources.${RESOURCE}.validation.server.operationId`],
      ["validation.multiplePathParams", `resources.${RESOURCE}.validation.rules.operationId`],
    ]);
    expect(issues[0]?.message).toBe(
      `Validation operation "${NESTED_OPERATION_ID}" has several path params`,
    );
  });

  it("should_report_multiple_path_params_when_operation_form_has_several", () => {
    const operation = { ...NESTED_OPERATION, validation: { mode: "both" } } as const;

    const issues = validateConfig(makeCatalog([], [operation]));

    expect(issues).toEqual([
      {
        code: "validation.multiplePathParams",
        resource: "products",
        field: "",
        path: `operations.${NESTED_OPERATION_ID}.validation`,
        message: `Validation operation "${NESTED_OPERATION_ID}" has several path params`,
      },
    ]);
  });

  it("should_report_multiple_path_params_when_check_operation_has_several", () => {
    const issues = issuesForEmail({ check: { operationId: NESTED_OPERATION_ID } });

    expect(issues).toEqual([
      {
        code: "check.multiplePathParams",
        resource: RESOURCE,
        field: EMAIL_FIELD.name,
        path: `resources.${RESOURCE}.fields.${EMAIL_FIELD.name}.check.operationId`,
        message: `Check operation "${NESTED_OPERATION_ID}" has several path params`,
      },
    ]);
  });
});
