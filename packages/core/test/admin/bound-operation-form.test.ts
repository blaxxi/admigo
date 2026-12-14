import { describe, expect, it } from "vitest";
import { createAdmin, resolveConfig } from "../../src/index.js";
import { fakeAdapter } from "../fake-adapter.js";
import { makeField, makeGenerated, makeOperation, makeResource } from "../factories.js";

const email = makeField({ name: "email", type: "email", required: true });
const CLIENTS = makeResource({
  name: "clients",
  path: "/clients",
  fields: [makeField({ name: "id", readOnly: true }), email, makeField({ name: "company" })],
});

function body(fields = [email]) {
  return { contentTypes: ["application/json"], fieldsByContentType: {}, required: true, fields };
}

const create = makeOperation({
  id: "createClient",
  method: "post",
  path: "/clients",
  resource: "clients",
  scope: "collection",
  crud: "create",
  body: body(),
});
const update = makeOperation({
  id: "updateClient",
  method: "patch",
  path: "/clients/{id}",
  resource: "clients",
  scope: "member",
  crud: "update",
  body: body(),
});

function formField(mode: "create" | "update", name: string) {
  const config = resolveConfig(
    makeGenerated({ resources: [CLIENTS], operations: [create, update] }),
    {
      operations: {
        createClient: {
          fields: { email: { transform: "lowercase", messages: { format: "Use a work email" } } },
        },
      },
    },
  );
  return createAdmin(config, { adapter: fakeAdapter().adapter })
    .resource("clients")
    .form(mode)
    .fields.find((field) => field.name === name);
}

describe("resource forms read the bound operation's field overrides", () => {
  it("should_take_the_form_behavior_of_the_create_operation_field", () => {
    expect(formField("create", "email")).toMatchObject({
      transform: "lowercase",
      messages: { format: "Use a work email" },
    });
  });

  it("should_keep_the_update_form_to_its_own_operation", () => {
    expect(formField("update", "email")?.transform).toBeUndefined();
  });

  it("should_leave_fields_the_operation_does_not_name", () => {
    expect(formField("create", "company")?.transform).toBeUndefined();
  });
});

const LABEL = "Work email (optional)";
const HELP = "We send the invite here";

function copiedAdmin() {
  const config = resolveConfig(
    makeGenerated({ resources: [CLIENTS], operations: [create, update] }),
    { operations: { createClient: { fields: { email: { label: LABEL, description: HELP } } } } },
  );
  return createAdmin(config, { adapter: fakeAdapter().adapter });
}

describe("resource forms read the bound operation's field copy", () => {
  it("should_label_and_describe_the_create_form_field_as_the_operation_does", () => {
    const field = copiedAdmin()
      .resource("clients")
      .form("create")
      .fields.find((candidate) => candidate.name === "email");

    expect(field?.surfaces?.form?.label).toBe(LABEL);
    expect(field?.description).toBe(HELP);
  });

  it("should_keep_the_resource_field_label_off_the_form", () => {
    const admin = copiedAdmin();
    const field = admin.resource("clients").def.fields.find((f) => f.name === "email");
    const updated = admin
      .resource("clients")
      .form("update")
      .fields.find((candidate) => candidate.name === "email");

    expect(field?.label).not.toBe(LABEL);
    expect(field?.description).toBeUndefined();
    expect(updated?.surfaces?.form?.label).toBeUndefined();
    expect(updated?.description).toBeUndefined();
  });

  it("should_not_carry_an_introspected_operation_label_into_the_form", () => {
    const admin = createAdmin(
      resolveConfig(
        makeGenerated({
          resources: [CLIENTS],
          operations: [
            { ...create, body: body([{ ...email, label: "Email address", description: "x" }]) },
          ],
        }),
      ),
      { adapter: fakeAdapter().adapter },
    );
    const field = admin
      .resource("clients")
      .form("create")
      .fields.find((candidate) => candidate.name === "email");

    expect(field?.surfaces?.form?.label).toBeUndefined();
    expect(field?.description).toBeUndefined();
  });
});
