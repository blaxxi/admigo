import { describe, expect, it } from "vitest";
import { actionConfirmTitle } from "../../src/i18n/keys.js";
import { translationKey } from "../../src/index.js";

const RESOURCE = "products";
const FIELD = "status";
const OPERATION_ID = "products.bulkArchive";
const CONFIRM_TITLE_KEY = "actions.confirm.title";

describe("translationKey", () => {
  it("should_build_resource_label_key_when_target_has_resource_only", () => {
    const target = { resource: RESOURCE };

    const key = translationKey(target);

    expect(key).toBe("resources.products.label");
  });

  it("should_build_field_key_when_target_has_resource_and_field", () => {
    const target = { resource: RESOURCE, field: FIELD };

    const key = translationKey(target);

    expect(key).toBe("resources.products.fields.status");
  });

  it("should_build_relation_key_when_target_has_resource_and_relation", () => {
    const target = { resource: "customers", relation: "orders" };

    const key = translationKey(target);

    expect(key).toBe("resources.customers.relations.orders");
  });

  it("should_keep_operation_id_verbatim_when_target_has_operation", () => {
    const target = { operation: OPERATION_ID };

    const key = translationKey(target);

    expect(key).toBe("operations.products.bulkArchive.label");
  });

  it("should_build_enum_key_when_target_has_string_value", () => {
    const target = { resource: RESOURCE, field: FIELD, value: "in stock" };

    const key = translationKey(target);

    expect(key).toBe("resources.products.enums.status.in stock");
  });

  it("should_build_enum_key_when_target_has_boolean_value", () => {
    const target = { resource: RESOURCE, field: FIELD, value: true };

    const key = translationKey(target);

    expect(key).toBe("resources.products.enums.status.true");
  });

  it.each([
    [true, "true"],
    [false, "false"],
    [3, "3"],
    [0.5, "0.5"],
  ])("should_stringify_value_when_enum_value_is_%s", (value, suffix) => {
    const target = { resource: RESOURCE, field: FIELD, value };

    const key = translationKey(target);

    expect(key).toBe(`resources.products.enums.status.${suffix}`);
  });

  it("should_keep_special_characters_verbatim_when_names_contain_dots", () => {
    const fieldTarget = { resource: "a.b", field: "c/d" };
    const enumTarget = { resource: "r", field: "f", value: "x.y/z" };

    const keys = [translationKey(fieldTarget), translationKey(enumTarget)];

    expect(keys).toEqual(["resources.a.b.fields.c/d", "resources.r.enums.f.x.y/z"]);
  });
});

describe("actionConfirmTitle", () => {
  it("should_share_one_key_when_action_labels_differ", () => {
    const labels = ["Refund", "Archive"];

    const keys = labels.map((label) => actionConfirmTitle(label).key);

    expect(keys).toEqual([CONFIRM_TITLE_KEY, CONFIRM_TITLE_KEY]);
  });

  it("should_pass_the_action_label_as_the_label_param_of_the_confirm_title", () => {
    const title = actionConfirmTitle("Refund");

    expect(title).toEqual({ key: CONFIRM_TITLE_KEY, params: { label: "Refund" } });
  });
});
