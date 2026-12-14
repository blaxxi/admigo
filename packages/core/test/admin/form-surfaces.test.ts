import { describe, expect, it } from "vitest";
import { createAdmin, resolveConfig } from "../../src/index.js";
import { fakeAdapter } from "../fake-adapter.js";
import { makeField, makeGenerated, makeOperation, makeResource } from "../factories.js";

const GUIDES = makeResource({
  name: "guides",
  path: "/guides",
  fields: [
    makeField({ name: "id", type: "integer", readOnly: true }),
    makeField({ name: "title" }),
    makeField({ name: "product", writeOnly: true, absentFrom: ["list", "record", "update"] }),
    makeField({
      name: "expected_version",
      type: "integer",
      writeOnly: true,
      absentFrom: ["list", "record", "create"],
    }),
  ],
});

function formNames(mode: "create" | "update"): readonly string[] {
  const admin = createAdmin(resolveConfig(makeGenerated({ resources: [GUIDES] })), {
    adapter: fakeAdapter().adapter,
  });
  return admin
    .resource("guides")
    .form(mode)
    .fields.map((field) => field.name);
}

describe("forms per request body", () => {
  it("should_offer_only_create_body_fields_when_creating", () => {
    expect(formNames("create")).toEqual(["title", "product"]);
  });

  it("should_offer_only_update_body_fields_when_editing", () => {
    expect(formNames("update")).toEqual(["title", "expected_version"]);
  });
});

describe("update inputs from the record", () => {
  it("should_leave_a_field_the_update_operation_maps_out_of_the_edit_form", () => {
    const update = makeOperation({
      id: "guides.update",
      method: "put",
      path: "/guides/{id}",
      resource: "guides",
      scope: "member",
      crud: "update",
    });
    const config = resolveConfig(makeGenerated({ resources: [GUIDES], operations: [update] }), {
      operations: { "guides.update": { input: { expected_version: "$record.version" } } },
    });
    const guides = createAdmin(config, { adapter: fakeAdapter().adapter }).resource("guides");

    expect(config.operations.find((operation) => operation.id === "guides.update")?.input).toEqual({
      expected_version: "$record.version",
    });
    expect(guides.form("update").fields.map((field) => field.name)).toEqual(["title"]);
  });
});

describe("fixed field values", () => {
  const SOURCES = makeResource({
    name: "sources",
    path: "/sources",
    fields: [
      makeField({ name: "id", type: "integer", readOnly: true }),
      makeField({ name: "title" }),
      makeField({ name: "kind", required: true }),
    ],
  });

  function sources() {
    const fake = fakeAdapter({ create: async (_def, data) => Promise.resolve({ id: 1, ...data }) });
    const config = resolveConfig(makeGenerated({ resources: [SOURCES] }), {
      resources: { sources: { fields: { kind: { fixed: "official_pdf" } } } },
    });
    return { fake, resource: createAdmin(config, { adapter: fake.adapter }).resource("sources") };
  }

  it("should_leave_a_fixed_field_out_of_both_forms", () => {
    const { resource } = sources();

    expect(resource.form("create").fields.map((field) => field.name)).toEqual(["title"]);
    expect(resource.form("update").fields.map((field) => field.name)).toEqual(["title"]);
  });

  it("should_send_the_fixed_value_with_every_create", async () => {
    const { fake, resource } = sources();

    await resource.create({ title: "Manual", kind: "scan" });

    expect(fake.calls.find((call) => call.method === "create")?.args[1]).toEqual({
      title: "Manual",
      kind: "official_pdf",
    });
  });
});

describe("submission keys", () => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const SOURCES = makeResource({
    name: "sources",
    path: "/sources",
    fields: [
      makeField({ name: "id", type: "integer", readOnly: true }),
      makeField({ name: "title" }),
      makeField({ name: "idempotency_key", required: true }),
    ],
  });

  function sources(fail: { count: number } = { count: 0 }) {
    const fake = fakeAdapter({
      create: async (_def, data) => {
        if (fail.count > 0) {
          fail.count -= 1;
          return Promise.reject(new Error("offline"));
        }
        return Promise.resolve({ id: 1, ...data });
      },
    });
    const config = resolveConfig(makeGenerated({ resources: [SOURCES] }), {
      resources: {
        sources: {
          fields: { idempotency_key: { generate: { kind: "uuid", auto: "submission" } } },
        },
      },
    });
    const resource = createAdmin(config, { adapter: fake.adapter }).resource("sources");
    const keys = () =>
      fake.calls
        .filter((call) => call.method === "create")
        .map((call) => (call.args[1] as Record<string, unknown>)["idempotency_key"]);
    return { resource, keys };
  }

  it("should_leave_the_key_out_of_both_forms", () => {
    const { resource } = sources();

    expect(resource.form("create").fields.map((field) => field.name)).toEqual(["title"]);
    expect(resource.form("update").fields.map((field) => field.name)).toEqual(["title"]);
  });

  it("should_send_a_new_uuid_with_each_create", async () => {
    const { resource, keys } = sources();

    await resource.create({ title: "Manual" });
    await resource.create({ title: "Manual" });

    const [first, second] = keys();
    expect(first).toMatch(UUID);
    expect(second).toMatch(UUID);
    expect(second).not.toBe(first);
  });

  it("should_keep_the_key_when_the_same_values_are_retried_after_a_failure", async () => {
    const { resource, keys } = sources({ count: 1 });

    await expect(resource.create({ title: "Manual" })).rejects.toThrow("offline");
    await resource.create({ title: "Manual" });

    const [failed, retried] = keys();
    expect(retried).toBe(failed);
  });

  it("should_draw_a_new_key_when_the_values_change_before_the_retry", async () => {
    const { resource, keys } = sources({ count: 1 });

    await expect(resource.create({ title: "Manual" })).rejects.toThrow("offline");
    await resource.create({ title: "Manual, second edition" });

    const [failed, changed] = keys();
    expect(changed).not.toBe(failed);
  });
});
