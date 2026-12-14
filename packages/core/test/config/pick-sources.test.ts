import { describe, expect, it } from "vitest";
import { parseConfigOverrides } from "../../src/config/parse.js";
import { resolveConfig } from "../../src/config/resolve.js";
import { validateConfig } from "../../src/config/validate/index.js";
import type { FieldDef } from "../../src/model/index.js";
import {
  makeCatalog,
  makeField,
  makeGenerated,
  makeOperation,
  makeResource,
} from "../factories.js";

const MEMBERS_OP = "groups.memberIds";
const LOOKUP_OP = "parcels.lookup";
const BLOCK_OP = "parcels.block";
const GHOST = "ghost";

const GROUP_PICK = {
  label: "Add a group's members",
  operationId: MEMBERS_OP,
  from: { resource: "groups", param: "group" },
  path: "data",
};
const LOOKUP_PICK = {
  label: "Find by SKU",
  operationId: LOOKUP_OP,
  search: "sku",
  path: "data",
  valueField: "key",
  labelField: "title",
  preselectWhen: { field: "archived", op: "eq" as const, value: true },
};

const memberIds = makeOperation({
  id: MEMBERS_OP,
  method: "get",
  path: "/groups/{group}/member-ids",
  resource: undefined,
  scope: "other",
  params: [{ name: "group", in: "path", required: true, field: makeField({ name: "group" }) }],
});
const lookup = makeOperation({
  id: LOOKUP_OP,
  method: "get",
  path: "/parcels/lookup",
  resource: undefined,
  scope: "other",
  params: [{ name: "sku", in: "query", required: true, field: makeField({ name: "sku" }) }],
});
const block = makeOperation({
  id: BLOCK_OP,
  path: "/parcels/block",
  resource: undefined,
  scope: "other",
  body: {
    contentTypes: ["application/json"],
    fields: [makeField({ name: "parcels", type: "list", items: makeField({ name: "item" }) })],
    fieldsByContentType: {},
    required: true,
  },
});
const groups = makeResource({ name: "groups", path: "/groups" });

function audience(pick: FieldDef["pick"]) {
  return makeResource({
    name: "audiences",
    path: "/audiences",
    fields: [
      makeField({ name: "id", type: "integer", readOnly: true }),
      makeField({ name: "user_ids", type: "list", items: makeField({ name: "item" }), pick }),
    ],
  });
}

function codes(pick: FieldDef["pick"]) {
  return validateConfig(makeCatalog([audience(pick), groups], [memberIds, lookup])).map(
    (issue) => issue.code,
  );
}

describe("pick sources", () => {
  it("should_accept_a_group_expansion_and_a_lookup_on_a_list_field", () => {
    expect(() =>
      parseConfigOverrides({
        resources: { audiences: { fields: { user_ids: { pick: [GROUP_PICK, LOOKUP_PICK] } } } },
      }),
    ).not.toThrow();
    expect(codes([GROUP_PICK, LOOKUP_PICK])).toEqual([]);
  });

  it("should_reject_a_source_that_neither_picks_a_record_nor_searches", () => {
    expect(() =>
      parseConfigOverrides({
        resources: {
          audiences: {
            fields: { user_ids: { pick: [{ label: "Broken", operationId: MEMBERS_OP }] } },
          },
        },
      }),
    ).toThrow();
  });

  it("should_report_an_unknown_operation_resource_or_param", () => {
    expect(codes([{ ...GROUP_PICK, operationId: GHOST }])).toContain("options.unknownOperation");
    expect(codes([{ ...GROUP_PICK, from: { resource: GHOST, param: "group" } }])).toContain(
      "options.unknownResource",
    );
    expect(codes([{ ...LOOKUP_PICK, search: GHOST }])).toContain("options.unknownParam");
  });

  it("should_put_a_pick_source_on_an_action_input_through_operation_fields", () => {
    const generated = makeGenerated({ resources: [], operations: [lookup, block] });

    const out = resolveConfig(generated, {
      operations: { [BLOCK_OP]: { fields: { parcels: { pick: [LOOKUP_PICK] } } } },
    });

    const parcels = out.operations
      .find((operation) => operation.id === BLOCK_OP)
      ?.body?.fields.find((field) => field.name === "parcels");
    expect(parcels?.pick).toEqual([LOOKUP_PICK]);
    expect(validateConfig(out)).toEqual([]);
  });
});
