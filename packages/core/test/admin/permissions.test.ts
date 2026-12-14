import { describe, expect, it, vi } from "vitest";
import type { DataAdapter, PermissionGrant } from "../../src/adapter/index.js";
import { createAdmin, resolveConfig } from "../../src/index.js";
import type { ResourceDef } from "../../src/index.js";
import { fakeAdapter } from "../fake-adapter.js";
import { makeGenerated, makeOperation, makeResource } from "../factories.js";

const ARCHIVE = makeOperation({ id: "archive", resource: "products", scope: "member" });
const READ_ONLY_REASON = "Viewers can only read products";
const ALLOWED = { allowed: true };

function adminWith(
  options: {
    readonly permissions?: (
      resource: ResourceDef,
      opts: { readonly signal?: AbortSignal },
    ) => PermissionGrant | Promise<PermissionGrant>;
    readonly adapter?: Partial<DataAdapter>;
    readonly resource?: Partial<ResourceDef>;
  } = {},
) {
  const config = resolveConfig(
    makeGenerated({
      resources: [makeResource(options.resource)],
      operations: [ARCHIVE],
    }),
  );
  const adapter = { ...fakeAdapter().adapter, ...options.adapter };
  return createAdmin(config, {
    adapter,
    ...(options.permissions !== undefined && { permissions: options.permissions }),
  }).resource("products");
}

describe("resource permissions", () => {
  it("should_allow_every_declared_operation_when_no_source_is_configured", async () => {
    const permissions = await adminWith().permissions();

    expect(permissions).toEqual({
      read: ALLOWED,
      create: ALLOWED,
      update: ALLOWED,
      delete: ALLOWED,
      actions: { archive: ALLOWED },
    });
  });

  it("should_deny_without_a_reason_when_the_resource_does_not_offer_the_operation", async () => {
    const products = adminWith({
      resource: {
        operations: { list: true, get: true, create: false, update: true, delete: false },
      },
      permissions: () => ({ create: true, delete: true }),
    });

    const permissions = await products.permissions();

    expect(permissions.create).toEqual({ allowed: false });
    expect(permissions.delete).toEqual({ allowed: false });
    expect(permissions.update).toEqual(ALLOWED);
  });

  it("should_apply_grants_with_reasons_when_the_configured_source_denies_writes", async () => {
    const source = vi.fn(() =>
      Promise.resolve({
        create: { allowed: false, reason: READ_ONLY_REASON },
        update: false,
        actions: { archive: { allowed: false, reason: READ_ONLY_REASON } },
      }),
    );
    const products = adminWith({ permissions: source });
    const { signal } = new AbortController();

    const permissions = await products.permissions({ signal });

    expect(permissions).toEqual({
      read: ALLOWED,
      create: { allowed: false, reason: READ_ONLY_REASON },
      update: { allowed: false },
      delete: ALLOWED,
      actions: { archive: { allowed: false, reason: READ_ONLY_REASON } },
    });
    expect(source).toHaveBeenCalledWith(products.def, { signal });
  });

  it("should_read_grants_from_the_adapter_when_the_admin_has_no_source", async () => {
    const products = adminWith({
      adapter: { permissions: () => Promise.resolve({ delete: false }) },
    });

    expect((await products.permissions()).delete).toEqual({ allowed: false });
  });

  it("should_prefer_the_admin_source_over_the_adapter", async () => {
    const products = adminWith({
      adapter: { permissions: () => Promise.resolve({ delete: false }) },
      permissions: () => ({}),
    });

    expect((await products.permissions()).delete).toEqual(ALLOWED);
  });

  it("should_reject_when_the_source_fails", async () => {
    const failure = new Error("Permissions unavailable");
    const products = adminWith({ permissions: () => Promise.reject(failure) });

    await expect(products.permissions()).rejects.toBe(failure);
  });

  it("should_ignore_grants_for_unknown_actions", async () => {
    const products = adminWith({ permissions: () => ({ actions: { purge: false } }) });

    expect((await products.permissions()).actions).toEqual({ archive: ALLOWED });
  });
});

describe("role access", () => {
  const EDITOR = "editor";
  const PLANNER = "planner";
  const PRICE = {
    name: "price",
    type: "number" as const,
    label: "Price",
    nullable: false,
    readOnly: false,
    required: false,
  };

  function adminFor(resource: Partial<ResourceDef>) {
    const config = resolveConfig(
      makeGenerated({ resources: [makeResource(resource)], operations: [ARCHIVE] }),
    );
    return createAdmin(config, { adapter: fakeAdapter().adapter });
  }

  const limited = adminFor({
    access: {
      read: [EDITOR, PLANNER],
      create: [EDITOR],
      update: [EDITOR],
      delete: [EDITOR],
      actions: { archive: [EDITOR] },
    },
  });

  it("should_return_the_same_admin_when_no_access_rules_exist", () => {
    const admin = adminFor({});

    expect(admin.as(PLANNER)).toBe(admin);
  });

  it("should_hide_a_resource_from_roles_it_does_not_name", () => {
    expect(limited.as("guest").resources).toEqual([]);
    expect(limited.as(undefined).resources).toEqual([]);
    expect(limited.as(PLANNER).resources.map((r) => r.def.name)).toEqual(["products"]);
  });

  it("should_offer_writes_and_actions_only_to_the_roles_they_name", async () => {
    const planner = await limited.as(PLANNER).resource("products").permissions();
    const editor = await limited.as(EDITOR).resource("products").permissions();

    expect(planner).toEqual({
      read: ALLOWED,
      create: { allowed: false },
      update: { allowed: false },
      delete: { allowed: false },
      actions: {},
    });
    expect(editor).toMatchObject({ update: ALLOWED, actions: { archive: ALLOWED } });
  });

  it("should_hide_or_lock_fields_by_role", () => {
    const admin = adminFor({
      fields: [
        { ...PRICE, access: { read: [EDITOR, PLANNER], update: [EDITOR] } },
        { ...PRICE, name: "cost", label: "Cost", access: { read: [EDITOR] } },
      ],
    });

    const fields = admin.as(PLANNER).resource("products").def.fields;

    expect(fields.map((field) => [field.name, field.readOnly])).toEqual([["price", true]]);
  });

  it("should_keep_the_same_view_for_a_role", () => {
    expect(limited.as(EDITOR)).toBe(limited.as(EDITOR));
  });

  it("should_take_a_read_grant_from_the_permission_source", async () => {
    const products = adminWith({ permissions: () => ({ read: false }) });

    expect((await products.permissions()).read).toEqual({ allowed: false });
  });
});
