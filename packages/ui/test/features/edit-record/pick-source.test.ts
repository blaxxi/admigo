import type { FieldDef, OperationDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import {
  addPicked,
  pickInput,
  pickRows,
  pickValue,
  preselected,
} from "../../../src/entities/resource/model/pick-source";

type Source = NonNullable<FieldDef["pick"]>[number];

const GROUP: Source = {
  label: "Add a group's members",
  operationId: "groups.memberIds",
  from: { resource: "groups", param: "group" },
  path: "data",
};
const LOOKUP: Source = {
  label: "Find by SKU",
  operationId: "parcels.lookup",
  search: "sku",
  path: "data",
  valueField: "key",
  labelField: "title",
  preselectWhen: { field: "archived", op: "eq", value: true },
};
const EXCLUDE: Source = { ...GROUP, item: { field: "id", values: { is_excluded: true } } };

function operation(params: OperationDef["params"]): OperationDef {
  return {
    id: "op",
    method: "get",
    path: "/x",
    label: "Op",
    tags: [],
    params,
    scope: "other",
  };
}

const PATH_PARAM = operation([
  {
    name: "group",
    in: "path",
    required: true,
    field: {
      name: "group",
      type: "integer",
      label: "Group",
      nullable: false,
      readOnly: false,
      required: true,
    },
  },
]);
const QUERY_PARAM = operation([
  {
    name: "sku",
    in: "query",
    required: true,
    field: {
      name: "sku",
      type: "string",
      label: "SKU",
      nullable: false,
      readOnly: false,
      required: true,
    },
  },
]);

describe("pick sources", () => {
  it("should_read_plain_ids_and_rows_at_the_path", () => {
    expect(pickRows({ data: [4, 5] }, "data")).toEqual([4, 5]);
    expect(pickRows({ data: [{ key: "a" }] }, "data")).toEqual([{ key: "a" }]);
    expect(pickRows({ other: 1 }, "data")).toEqual([]);
  });

  it("should_take_the_value_field_or_the_row_itself", () => {
    expect(pickValue(LOOKUP, { key: "parcel-1", title: "Parcel" })).toBe("parcel-1");
    expect(pickValue(GROUP, 7)).toBe(7);
  });

  it("should_send_the_picked_record_as_a_path_param_and_a_term_as_a_query_param", () => {
    expect(pickInput(GROUP, PATH_PARAM, 3)).toEqual({ path: { group: 3 } });
    expect(pickInput(LOOKUP, QUERY_PARAM, "LMP123")).toEqual({ query: { sku: "LMP123" } });
  });

  it("should_add_new_values_once_and_keep_the_ones_already_there", () => {
    expect(addPicked(GROUP, [1, 2], [2, 3, 3])).toEqual([1, 2, 3]);
    expect(addPicked(GROUP, undefined, [5])).toEqual([5]);
  });

  it("should_wrap_values_into_list_items_when_the_list_holds_objects", () => {
    const current = [{ id: 1, is_excluded: false }];

    expect(addPicked(EXCLUDE, current, [1, 2])).toEqual([
      { id: 1, is_excluded: false },
      { id: 2, is_excluded: true },
    ]);
  });

  it("should_preselect_the_rows_the_rule_matches", () => {
    const rows = [
      { key: "a", archived: true },
      { key: "b", archived: false },
    ];

    expect(preselected(LOOKUP, rows)).toEqual(["a"]);
    expect(preselected(GROUP, [1, 2])).toEqual([]);
  });
});
