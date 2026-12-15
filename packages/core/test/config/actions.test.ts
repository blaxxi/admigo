import { describe, expect, it } from "vitest";
import { resolveConfig } from "../../src/config/resolve.js";
import type { ConfigOverrides } from "../../src/config/types.js";
import { introspectOpenApi } from "../../src/openapi/index.js";
import type { OperationDef } from "../../src/model/index.js";
import { validateConfig } from "../../src/config/validate/index.js";
import { configOverridesSchema } from "../../src/config/schema.js";
import {
  makeCatalog,
  makeField,
  makeGenerated,
  makeOperation,
  makeResource,
} from "../factories.js";
import lumenStoreSpec from "../fixtures/lumen-store.openapi.json" with { type: "json" };

const CONFIRM_TITLE_KEY = "actions.confirm.title";

function confirmTitle(label: string) {
  return { key: CONFIRM_TITLE_KEY, params: { label } };
}

const SPEC_OPTIONS = {
  specUrl: "http://localhost:8080/docs/api.json",
  baseUrl: "http://localhost:8080/api",
};
const REFUND_ID = "orders.refund";
const BULK_ARCHIVE_ID = "products.bulkArchive";
const BULK_UPDATE_ID = "products.bulkUpdate";
const BULK_DELETE_ID = "products.bulkDelete";
const ME_ID = "me";
const ROW_AND_DETAIL = ["row", "detail"];
const IDS_FIELD = makeField({ name: "ids", type: "list", items: makeField({ type: "integer" }) });
const SELECTION_FIELD = makeField({ name: "selection", type: "json" });

function bodyOf(...fields: ReturnType<typeof makeField>[]): OperationDef["body"] {
  return {
    contentTypes: ["application/json"],
    fields,
    fieldsByContentType: { "application/json": fields },
    required: true,
  };
}

function actionsOf(operations: OperationDef[], overrides: ConfigOverrides = {}) {
  return resolveConfig(makeGenerated({ operations }), overrides).actions;
}

function actionFor(operation: OperationDef, overrides: ConfigOverrides = {}) {
  return actionsOf([operation], overrides).find((a) => a.operationId === operation.id);
}

function lumenActions(overrides: ConfigOverrides = {}) {
  const generated = introspectOpenApi(lumenStoreSpec, SPEC_OPTIONS);
  return resolveConfig(generated, overrides).actions;
}

describe("resolveConfig actions", () => {
  it("should_offer_one_action_per_variant_with_its_own_input_and_rule", () => {
    const sampled = { field: "sample_brands", op: "in", value: ["north"] } as const;
    const actions = lumenActions({
      operations: {
        [REFUND_ID]: {
          input: { reason: "duplicate" },
          variants: [
            { label: "Refund to card", input: { method: "card" }, visibleWhen: sampled },
            { label: "Refund as credit", input: { method: "credit" } },
          ],
        },
      },
    }).filter((action) => action.operationId === REFUND_ID);

    expect(actions.map((action) => [action.label, action.input, action.visibleWhen])).toEqual([
      ["Refund to card", { reason: "duplicate", method: "card" }, sampled],
      ["Refund as credit", { reason: "duplicate", method: "credit" }, undefined],
    ]);
    expect(actions.every((action) => action.destructive)).toBe(true);
  });

  it("should_place_one_operation_on_a_second_resource_with_its_own_input", () => {
    const operation = makeOperation({
      id: "sources.enabled",
      scope: "member",
      resource: "sources",
    });

    const actions = actionsOf([operation], {
      operations: {
        "sources.enabled": {
          placement: ["detail"],
          input: { version: "$record.version" },
          variants: [
            { label: "Disable", input: { enabled: "0" } },
            { label: "Enable", input: { enabled: "1" } },
          ],
          placements: [
            {
              resource: "revisions",
              placement: ["menu"],
              input: { source: "$record.source.id", version: "$record.source.version" },
              variants: [{ label: "Disable source", destructive: true, input: { enabled: "0" } }],
            },
          ],
        },
      },
    });

    expect(
      actions.map((action) => [action.resource, action.label, action.placement, action.input]),
    ).toEqual([
      ["sources", "Disable", ["detail"], { version: "$record.version", enabled: "0" }],
      ["sources", "Enable", ["detail"], { version: "$record.version", enabled: "1" }],
      [
        "revisions",
        "Disable source",
        ["menu"],
        { version: "$record.source.version", source: "$record.source.id", enabled: "0" },
      ],
    ]);
    expect(actions[2]?.destructive).toBe(true);
  });

  it("should_give_each_variant_its_own_tone_and_disabled_rule", () => {
    const enabled = { field: "enabled", op: "eq", value: true } as const;
    const operation = makeOperation({ id: "sources.enabled", scope: "member", resource: "orders" });

    const actions = actionsOf([operation], {
      operations: {
        "sources.enabled": {
          disabledWhen: { field: "locked", op: "eq", value: true },
          disabledReason: "Locked sources cannot change",
          variants: [
            { label: "Disable", destructive: true, input: { enabled: "0" } },
            {
              label: "Enable",
              input: { enabled: "1" },
              disabledWhen: enabled,
              disabledReason: "Already enabled",
            },
          ],
        },
      },
    });

    expect(
      actions.map((action) => [
        action.label,
        action.destructive,
        action.disabledWhen,
        action.disabledReason,
      ]),
    ).toEqual([
      ["Disable", true, { field: "locked", op: "eq", value: true }, "Locked sources cannot change"],
      ["Enable", false, enabled, "Already enabled"],
    ]);
  });

  it("should_mark_an_action_the_override_places_or_splits", () => {
    const operation = makeOperation({
      id: "parcels.enabled",
      scope: "member",
      path: "/parcels/{parcel}/enabled",
    });

    expect(actionFor(operation)?.explicit).toBeUndefined();
    expect(
      actionFor(operation, { operations: { "parcels.enabled": { placement: ["detail"] } } })
        ?.explicit,
    ).toBe(true);
    expect(
      actionFor(operation, {
        operations: { "parcels.enabled": { variants: [{ label: "Turn on" }] } },
      })?.explicit,
    ).toBe(true);
  });

  it("should_offer_a_crud_operation_as_actions_once_the_override_splits_it", () => {
    const update = makeOperation({
      id: "channels.update",
      method: "patch",
      path: "/channels/{channel}",
      scope: "member",
      crud: "update",
    });
    const variants = [
      { label: "Turn on", input: { enabled: "true" } },
      { label: "Turn off", input: { enabled: "false" } },
    ];

    expect(actionFor(update)).toBeUndefined();
    expect(
      actionsOf([update], { operations: { "channels.update": { variants } } }).map((a) => a.label),
    ).toEqual(["Turn on", "Turn off"]);
  });

  it("should_attach_a_create_operation_to_the_resource_the_override_names", () => {
    const create = makeOperation({
      id: "discoveries.store",
      path: "/discoveries",
      resource: "discoveries",
      crud: "create",
    });

    const [action] = actionsOf([create], {
      operations: {
        "discoveries.store": {
          resource: "products",
          scope: "member",
          input: { product: "$record.slug" },
          placement: ["detail"],
        },
      },
    });

    expect(action).toMatchObject({ resource: "products", placement: ["detail"] });
  });

  it("should_place_an_action_in_the_record_menu_only", () => {
    const operation = makeOperation({ id: "sources.enabled", scope: "member" });

    const [action] = actionsOf([operation], {
      operations: { "sources.enabled": { placement: ["menu"] } },
    });

    expect(action).toMatchObject({ placement: ["menu"], explicit: true });
  });

  it("should_carry_a_menu_heading_and_variant_hints", () => {
    const operation = makeOperation({ id: "discoveries.run", scope: "member" });

    const actions = actionsOf([operation], {
      operations: {
        "discoveries.run": {
          menu: "Find manuals now",
          menuHeading: "Document language",
          variants: [{ label: "German", hint: "de", input: { locale: "de" } }],
        },
      },
    });

    expect(actions[0]).toMatchObject({
      menu: "Find manuals now",
      menuHeading: "Document language",
      hint: "de",
    });
  });

  it("should_carry_the_list_field_an_action_dialog_shows", () => {
    const operation = makeOperation({
      id: "balances.top-ups.store",
      scope: "member",
      path: "/balances/{provider}/top-ups",
    });

    const [action] = actionsOf([operation], {
      operations: { "balances.top-ups.store": { items: "top_ups" } },
    });

    expect(action?.items).toBe("top_ups");
  });

  it("should_put_every_variant_in_the_named_menu_with_its_success_link", () => {
    const operation = makeOperation({
      id: "parcels.find",
      scope: "member",
      path: "/parcels/{parcel}/find",
    });
    const successLink = { label: "Open runs", href: "/runs?parcel={$record.id}" };

    const actions = actionsOf([operation], {
      operations: {
        "parcels.find": {
          menu: "Find now",
          successLink,
          variants: [
            { label: "English" },
            { label: "German", successLink: { label: "Runs", href: "/runs" } },
          ],
        },
      },
    });

    expect(actions.map(({ menu, successLink: link }) => [menu, link?.label])).toEqual([
      ["Find now", "Open runs"],
      ["Find now", "Runs"],
    ]);
  });

  it("should_keep_an_input_fallback_list_in_order", () => {
    const operation = makeOperation({ id: "sources.enabled", scope: "member", resource: "orders" });
    const versions = ["$record.draft.version", "$record.published.version", "0"];

    const action = actionFor(operation, {
      operations: { "sources.enabled": { input: { expected_version: versions } } },
    });

    expect(action?.input).toEqual({ expected_version: versions });
  });

  it("should_carry_the_pending_label_of_the_confirm_copy", () => {
    const operation = makeOperation({ id: "approve", scope: "member", resource: "orders" });

    const action = actionFor(operation, {
      operations: { approve: { confirm: { title: "Approve", pending: "Queuing import…" } } },
    });

    expect(action?.confirm?.pending).toBe("Queuing import…");
  });

  it("should_reject_a_variant_without_a_label", () => {
    const generated = introspectOpenApi(lumenStoreSpec, SPEC_OPTIONS);
    const overrides: ConfigOverrides = {
      operations: { [REFUND_ID]: { variants: [{ label: "" }] } },
    };

    expect(() => resolveConfig(generated, overrides)).toThrow(/variants/);
  });

  it("should_resolve_refund_as_destructive_row_and_detail_when_lumen_store", () => {
    const refund = lumenActions().find((a) => a.operationId === REFUND_ID);

    expect(refund).toEqual({
      operationId: REFUND_ID,
      resource: "orders",
      label: "Refund",
      placement: ROW_AND_DETAIL,
      destructive: true,
      confirm: { title: "Confirm refund", titleTranslation: confirmTitle("Refund") },
    });
  });

  it("should_never_resolve_a_read_as_destructive_when_its_name_says_refund", () => {
    const rules = lumenActions().find((a) => a.operationId === "orders.refundRules");

    expect(rules?.destructive).toBe(false);
    expect(rules).not.toHaveProperty("confirm");
  });

  it("should_resolve_bulk_archive_as_destructive_bulk_when_lumen_store", () => {
    const archive = lumenActions().find((a) => a.operationId === BULK_ARCHIVE_ID);

    expect(archive).toMatchObject({ placement: ["bulk"], destructive: true });
  });

  it("should_omit_native_bulk_operations_when_lumen_store", () => {
    const ids = lumenActions().map((a) => a.operationId);

    expect(ids).not.toContain(BULK_UPDATE_ID);
    expect(ids).not.toContain(BULK_DELETE_ID);
    expect(ids).toContain(BULK_ARCHIVE_ID);
  });

  it("should_omit_operation_when_resource_names_it_as_native_bulk", () => {
    const purge = makeOperation({ id: "products.purge", body: bodyOf(SELECTION_FIELD) });
    const generated = makeGenerated({ operations: [purge] });

    const config = resolveConfig(generated, {
      resources: { products: { bulk: { deleteOperationId: purge.id } } },
    });

    expect(config.actions).toEqual([]);
    expect(config.operations.map((o) => o.id)).toEqual([purge.id]);
  });

  it("should_keep_native_bulk_action_when_resource_disables_the_single_operation", () => {
    const purge = makeOperation({ id: "products.bulkDelete", body: bodyOf(SELECTION_FIELD) });
    const resource = makeResource({
      operations: { list: true, get: true, create: true, update: true, delete: false },
    });

    const config = resolveConfig(makeGenerated({ resources: [resource], operations: [purge] }), {});

    expect(config.actions.map((a) => a.operationId)).toEqual([purge.id]);
  });

  it("should_resolve_selection_operation_as_non_destructive_bulk_when_not_native", () => {
    const publish = makeOperation({
      id: "products.bulkPublish",
      label: "Bulk publish",
      body: bodyOf(SELECTION_FIELD),
    });

    expect(actionFor(publish)).toEqual({
      operationId: "products.bulkPublish",
      resource: "products",
      label: "Bulk publish",
      placement: ["bulk"],
      destructive: false,
    });
  });

  it("should_omit_crud_and_unplaced_operations_when_lumen_store", () => {
    const ids = lumenActions().map((a) => a.operationId);

    expect(ids).not.toContain(ME_ID);
    expect(ids).not.toContain("products.destroy");
    expect(ids).not.toContain("products.index");
  });

  it("should_place_in_list_when_collection_operation_has_no_selection_body", () => {
    const operation = makeOperation({ id: "products.export", scope: "collection" });

    expect(actionFor(operation)?.placement).toEqual(["list"]);
  });

  it("should_place_in_bulk_when_collection_body_has_ids_of_strings", () => {
    const ids = makeField({ name: "ids", type: "list", items: makeField({ type: "string" }) });
    const operation = makeOperation({ id: "products.tag", body: bodyOf(ids) });

    expect(actionFor(operation)?.placement).toEqual(["bulk"]);
  });

  it("should_place_in_list_when_ids_field_is_not_an_id_array", () => {
    const ids = makeField({ name: "ids", type: "string" });
    const operation = makeOperation({ id: "products.tag", body: bodyOf(ids) });

    expect(actionFor(operation)?.placement).toEqual(["list"]);
  });

  it("should_skip_operation_when_scope_is_other_without_override", () => {
    expect(actionFor(makeOperation({ id: ME_ID, scope: "other" }))).toBeUndefined();
  });

  it("should_use_override_placement_when_scope_is_other", () => {
    const operation = makeOperation({ id: ME_ID, scope: "other" });

    const action = actionFor(operation, { operations: { [ME_ID]: { placement: ["list"] } } });

    expect(action?.placement).toEqual(["list"]);
  });

  it("should_mark_destructive_when_method_is_delete", () => {
    const operation = makeOperation({
      id: "products.clear",
      method: "delete",
      scope: "collection",
      label: "Clear",
    });

    expect(actionFor(operation)).toMatchObject({
      destructive: true,
      confirm: { title: "Confirm clear", titleTranslation: confirmTitle("Clear") },
    });
  });

  it.each(["purge", "wipe", "cancel", "void", "ban", "remove", "destroy", "Delete"])(
    "should_mark_destructive_when_operation_id_segment_starts_with_%s",
    (verb) => {
      const operation = makeOperation({ id: `orders.${verb}`, scope: "member" });

      expect(actionFor(operation)?.destructive).toBe(true);
    },
  );

  it.each(["bulkDelete", "bulk_archive", "bulk-purge", "cancelOrder", "deleteMany", "void"])(
    "should_mark_destructive_when_intent_is_%s",
    (segment) => {
      const operation = makeOperation({ id: `orders.${segment}`, scope: "member" });

      expect(actionFor(operation)?.destructive).toBe(true);
    },
  );

  it.each(["bannerSync", "voidableList", "archivedExport", "cancelable", "removals", "bulkify"])(
    "should_not_mark_destructive_when_verb_is_only_a_word_prefix_in_%s",
    (segment) => {
      const operation = makeOperation({ id: `orders.${segment}`, scope: "member" });

      expect(actionFor(operation)?.destructive).toBe(false);
    },
  );

  it("should_keep_an_unplaced_action_with_its_settings_when_placement_override_is_empty", () => {
    const operation = makeOperation({ id: REFUND_ID, scope: "member" });
    const result = { path: "data.key" };

    expect(
      actionFor(operation, { operations: { [REFUND_ID]: { placement: [], result } } }),
    ).toMatchObject({ placement: [], result });
  });

  it("should_reject_overrides_when_placement_repeats_a_value", () => {
    const input = { operations: { [REFUND_ID]: { placement: ["row", "row"] } } };

    expect(() => resolveConfig(makeGenerated(), input)).toThrow(
      /operations\.orders\.refund\.placement/,
    );
  });

  it("should_carry_the_operation_resource_when_resolving_an_action", () => {
    const operation = makeOperation({ id: REFUND_ID, resource: "orders", scope: "member" });

    expect(actionFor(operation)?.resource).toBe("orders");
  });

  it("should_omit_resource_when_the_operation_has_none", () => {
    const operation = makeOperation({ id: ME_ID, resource: undefined, scope: "other" });

    const action = actionFor(operation, { operations: { [ME_ID]: { placement: ["list"] } } });

    expect(action).not.toHaveProperty("resource");
  });

  it("should_not_mark_destructive_when_verb_is_only_inside_the_segment", () => {
    const operation = makeOperation({ id: "orders.markCancelled", scope: "member" });

    expect(actionFor(operation)?.destructive).toBe(false);
  });

  it("should_infer_destructive_from_last_path_segment_when_id_is_synthesized", () => {
    const operation = makeOperation({
      id: "post /orders/{order}/refund",
      method: "post",
      path: "/orders/{order}/refund",
      scope: "member",
    });

    expect(actionFor(operation)?.destructive).toBe(true);
  });

  it("should_skip_path_parameters_when_inferring_from_synthesized_id", () => {
    const operation = makeOperation({
      id: "post /orders/refund/{order}",
      path: "/orders/refund/{order}",
      scope: "member",
    });

    expect(actionFor(operation)?.destructive).toBe(true);
  });

  it("should_use_operation_label_in_confirm_title_when_label_overridden", () => {
    const operation = makeOperation({ id: REFUND_ID, scope: "member", label: "Refund" });

    const action = actionFor(operation, {
      operations: { [REFUND_ID]: { label: "Give money back" } },
    });

    expect(action).toMatchObject({
      label: "Give money back",
      confirm: {
        title: "Confirm give money back",
        titleTranslation: confirmTitle("Give money back"),
      },
    });
  });

  it("should_prefer_overrides_when_given", () => {
    const operation = makeOperation({ id: REFUND_ID, scope: "member" });
    const confirm = { title: "Really?", body: "Cannot be undone", typeToConfirm: "refund" };

    const action = actionFor(operation, {
      operations: {
        [REFUND_ID]: {
          placement: ["detail"],
          destructive: false,
          confirm,
          visibleWhen: { field: "status", op: "eq", value: "paid" },
          successMessage: "Refunded",
        },
      },
    });

    expect(action).toEqual({
      operationId: REFUND_ID,
      resource: "products",
      label: operation.label,
      placement: ["detail"],
      destructive: false,
      explicit: true,
      confirm,
      visibleWhen: { field: "status", op: "eq", value: "paid" },
      successMessage: "Refunded",
    });
  });

  it("should_keep_a_success_message_turned_off_in_overrides_and_variants", () => {
    const operation = makeOperation({ id: REFUND_ID, scope: "member" });
    const overrides = {
      operations: {
        [REFUND_ID]: {
          successMessage: false,
          variants: [{ label: "Late" }, { label: "Broken", successMessage: "Logged" }],
        },
      },
    } as const;

    const actions = actionsOf([operation], overrides);

    expect(configOverridesSchema.safeParse(overrides).success).toBe(true);
    expect(actions.map((action) => [action.label, action.successMessage])).toEqual([
      ["Late", false],
      ["Broken", "Logged"],
    ]);
  });

  it("should_use_default_confirm_when_destructive_override_is_true", () => {
    const operation = makeOperation({ id: "orders.approve", scope: "member", label: "Approve" });

    const action = actionFor(operation, {
      operations: { "orders.approve": { destructive: true } },
    });

    expect(action?.confirm).toEqual({
      title: "Confirm approve",
      titleTranslation: confirmTitle("Approve"),
    });
  });

  it("should_produce_no_action_when_operation_is_hidden", () => {
    const operation = makeOperation({ id: REFUND_ID, scope: "member" });

    expect(actionsOf([operation], { operations: { [REFUND_ID]: { hidden: true } } })).toEqual([]);
  });

  it("should_produce_no_action_when_resource_is_excluded", () => {
    const generated = makeGenerated({
      resources: [makeResource({ name: "orders" })],
      operations: [makeOperation({ id: REFUND_ID, resource: "orders", scope: "member" })],
    });

    expect(resolveConfig(generated, { exclude: ["orders"] }).actions).toEqual([]);
  });

  it("should_detect_selection_body_when_field_is_named_selection", () => {
    const operation = makeOperation({ id: "products.restock", body: bodyOf(SELECTION_FIELD) });

    expect(actionFor(operation)?.placement).toEqual(["bulk"]);
  });

  it("should_place_in_bulk_when_ids_field_is_declared", () => {
    const operation = makeOperation({ id: "products.restock", body: bodyOf(IDS_FIELD) });

    expect(actionFor(operation)?.placement).toEqual(["bulk"]);
  });
});

describe("validateConfig actions", () => {
  const ORDERS = makeResource({
    name: "orders",
    fields: [makeField({ name: "status" })],
  });
  const refund = makeOperation({ id: REFUND_ID, resource: "orders", scope: "member" });

  function actionWith(visibleWhen: { field: string; op: "eq"; value: string }) {
    return {
      operationId: REFUND_ID,
      label: "Refund",
      placement: ["row" as const],
      destructive: true,
      visibleWhen,
    };
  }

  it("should_report_issue_when_action_rule_references_unknown_field", () => {
    const action = actionWith({ field: "ghost", op: "eq", value: "x" });

    const issues = validateConfig(makeCatalog([ORDERS], [refund], [action]));

    expect(issues).toEqual([
      {
        resource: "orders",
        field: "",
        path: `actions.${REFUND_ID}.visibleWhen`,
        code: "rule.unknownField",
        message: 'Rule references unknown field "ghost"',
      },
    ]);
  });

  it("should_check_the_disable_rule_and_picked_resources_of_an_action", () => {
    const action = {
      ...actionWith({ field: "status", op: "eq", value: "paid" }),
      disabledWhen: { field: "ghost", op: "empty" as const },
      params: { deposit: { resource: "ghosts" } },
    };

    const issues = validateConfig(makeCatalog([ORDERS], [refund], [action]));

    expect(issues.map(({ code, path }) => [code, path])).toEqual([
      ["rule.unknownField", `actions.${REFUND_ID}.disabledWhen`],
      ["options.unknownResource", `actions.${REFUND_ID}.params.deposit.resource`],
    ]);
  });

  it("should_read_the_rules_of_a_placed_action_against_its_own_resource", () => {
    const revisions = makeResource({
      name: "revisions",
      fields: [makeField({ name: "stage", type: "string" })],
    });
    const placed = {
      ...actionWith({ field: "stage", op: "eq", value: "draft" }),
      resource: "revisions",
    };
    const lost = {
      ...actionWith({ field: "status", op: "eq", value: "paid" }),
      resource: "ghosts",
    };

    const issues = validateConfig(makeCatalog([ORDERS, revisions], [refund], [placed, lost]));

    expect(issues.map(({ code, path }) => [code, path])).toEqual([
      ["action.unknownResource", `actions.${REFUND_ID}.resource`],
    ]);
  });

  describe("parent paths of an action placed on a related list", () => {
    const tokens = makeResource({
      name: "tokens",
      fields: [makeField({ name: "revokedAt", type: "datetime" })],
    });
    const accounts = makeResource({
      name: "accounts",
      fields: [
        makeField({ name: "liveTokens", type: "integer" }),
        makeField({ name: "balance", type: "integer" }),
      ],
      relations: [
        {
          name: "tokens",
          label: "Tokens",
          resource: "tokens",
          foreignKey: "account",
          kind: "hasMany",
        },
      ],
    });
    const issue = makeOperation({ id: "tokens.issue", resource: "tokens", scope: "collection" });

    function issueAction(parentField: string) {
      return {
        operationId: "tokens.issue",
        resource: "tokens",
        label: "Issue token",
        placement: ["list" as const],
        destructive: false,
        disabledWhen: { field: `$parent.${parentField}`, op: "gte" as const, value: 5 },
        review: {
          values: { to: { sum: [`$parent.${parentField}`, "$form.amount"] } },
          checks: [
            {
              when: { field: `$parent.${parentField}`, op: "lt" as const, value: 0 },
              message: "Too low",
            },
          ],
          notices: [{ when: { field: "$review.to", op: "lt" as const, value: 0 }, text: "Low" }],
        },
      };
    }

    it("should_accept_parent_paths_when_the_parent_resource_has_the_field", () => {
      const issues = validateConfig(
        makeCatalog([tokens, accounts], [issue], [issueAction("liveTokens")]),
      );

      expect(issues).toEqual([]);
    });

    it("should_report_parent_paths_when_the_parent_resource_lacks_the_field", () => {
      const issues = validateConfig(
        makeCatalog([tokens, accounts], [issue], [issueAction("ghost")]),
      );

      expect(issues.map(({ code, path, message }) => [code, path, message])).toEqual([
        [
          "rule.unknownField",
          "actions.tokens.issue.disabledWhen",
          'Rule references unknown field "$parent.ghost"',
        ],
        [
          "rule.unknownField",
          "actions.tokens.issue.review.values.to",
          'Rule references unknown field "$parent.ghost"',
        ],
        [
          "rule.unknownField",
          "actions.tokens.issue.review.checks[0].when",
          'Rule references unknown field "$parent.ghost"',
        ],
      ]);
    });

    it("should_report_parent_paths_when_no_resource_lists_the_action_resource", () => {
      const issues = validateConfig(makeCatalog([tokens], [issue], [issueAction("liveTokens")]));

      expect(issues.map(({ path }) => path)).toEqual([
        "actions.tokens.issue.disabledWhen",
        "actions.tokens.issue.review.values.to",
        "actions.tokens.issue.review.checks[0].when",
      ]);
    });
  });

  it("should_accept_action_rule_when_field_exists_on_resource", () => {
    const action = actionWith({ field: "status", op: "eq", value: "paid" });

    expect(validateConfig(makeCatalog([ORDERS], [refund], [action]))).toEqual([]);
  });

  it("should_validate_against_body_fields_when_operation_has_no_resource", () => {
    const operation = makeOperation({
      id: REFUND_ID,
      resource: undefined,
      scope: "other",
      body: bodyOf(makeField({ name: "amount" })),
    });

    const known = validateConfig(
      makeCatalog([ORDERS], [operation], [actionWith({ field: "amount", op: "eq", value: "1" })]),
    );
    const unknown = validateConfig(
      makeCatalog([ORDERS], [operation], [actionWith({ field: "status", op: "eq", value: "1" })]),
    );

    expect(known).toEqual([]);
    expect(unknown).toHaveLength(1);
  });

  it("should_skip_action_when_its_operation_is_not_in_the_config", () => {
    const action = actionWith({ field: "ghost", op: "eq", value: "x" });

    expect(validateConfig(makeCatalog([ORDERS], [], [action]))).toEqual([]);
  });

  it("should_carry_action_behavior_from_the_override_when_set", () => {
    const behavior = {
      input: { user_id: "$me.id", amount: "$form.amount", product: "$record.slug" },
      params: { userPayment: { resource: "deposits" } },
      result: { path: "data.url", copy: true },
      redirect: { from: "data.url", returnParam: "return_to" },
      disabledWhen: { field: "locked", op: "eq", value: true },
      confirm: {
        title: "Pay {amount}",
        body: "{$preview.from} to {$preview.to}",
        preview: "quote",
      },
    } as const;
    const operation = makeOperation({ id: "pay", scope: "member", resource: "orders" });

    const action = actionFor(operation, { operations: { pay: behavior } });

    expect(action).toMatchObject(behavior);
  });

  it("should_place_a_member_action_whose_extra_ids_are_picked", () => {
    const operation = makeOperation({
      id: "attach",
      scope: "member",
      resource: "orders",
      path: "/orders/{order}/deposits/{deposit}",
      params: [
        { name: "order", in: "path", required: true, field: makeField({ name: "order" }) },
        { name: "deposit", in: "path", required: true, field: makeField({ name: "deposit" }) },
      ],
    });

    expect(actionFor(operation)).toBeUndefined();
    expect(
      actionFor(operation, {
        operations: { attach: { params: { deposit: { resource: "deposits" } } } },
      })?.placement,
    ).toEqual(ROW_AND_DETAIL);
  });

  it("should_offer_a_redirect_action_for_a_read_operation", () => {
    const operation = makeOperation({
      id: "connect",
      method: "get",
      scope: "member",
      resource: "orders",
    });

    const action = actionFor(operation, {
      operations: { connect: { redirect: { returnParam: "back" } } },
    });

    expect(action?.redirect).toEqual({ returnParam: "back" });
  });
});
