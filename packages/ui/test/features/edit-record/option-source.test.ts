import { describe, expect, it } from "vitest";
import {
  ruleOptions,
  rowsAt,
  sourceOptions,
} from "../../../src/entities/resource/model/option-source";

const AGENCIES = [
  { id: 1, name: "North", active: true },
  { id: 2, name: "South", active: false },
];

describe("option sources", () => {
  it("should_read_rows_at_a_path_inside_an_object_response", () => {
    expect(rowsAt({ agencies: AGENCIES, theme: "dark" }, "agencies")).toEqual(AGENCIES);
  });

  it("should_read_rows_from_a_list_envelope_when_no_path_is_given", () => {
    expect(rowsAt({ data: AGENCIES }, undefined)).toEqual(AGENCIES);
  });

  it("should_disable_options_whose_row_matches_the_rule", () => {
    const options = sourceOptions(
      {
        kind: "operation",
        operationId: "flow.settings",
        path: "agencies",
        valueField: "id",
        labelField: "name",
        disabledWhen: { field: "active", op: "eq", value: false },
      },
      AGENCIES,
    );

    expect(options).toEqual([
      { value: 1, label: "North", disabled: false, row: AGENCIES[0] },
      { value: 2, label: "South", disabled: true, row: AGENCIES[1] },
    ]);
  });

  it("should_read_rows_from_nested_lists_on_a_path", () => {
    const body = {
      data: [
        {
          id: 1,
          product_versions: [
            { id: 10, name: "First" },
            { id: 11, name: "Second" },
          ],
        },
        { id: 2, product_versions: [{ id: 11, name: "Second" }] },
        { id: 3 },
      ],
    };

    expect(rowsAt(body, "data[].product_versions[]")).toEqual([
      { id: 10, name: "First" },
      { id: 11, name: "Second" },
      { id: 11, name: "Second" },
    ]);
  });

  it("should_list_each_value_once", () => {
    const options = sourceOptions(
      { kind: "operation", operationId: "rules", valueField: "id", labelField: "name" },
      [
        { id: 10, name: "First" },
        { id: 11, name: "Second" },
        { id: 10, name: "First" },
      ],
    );

    expect(options.map((option) => option.value)).toEqual([10, 11]);
  });

  it("should_hide_and_disable_rows_by_rules_reading_the_parent_row_and_the_form", () => {
    const source = {
      kind: "operation",
      operationId: "pages",
      path: "data[].regions[]",
      valueField: "id",
      labelField: "name",
      hiddenWhen: { field: "$parent.page", op: "eq", valueField: "$form.page" },
      disabledWhen: { field: "id", op: "eq", valueField: "$form.taken" },
    } as const;
    const body = {
      data: [
        { page: 1, regions: [{ id: 10, name: "Top" }] },
        {
          page: 2,
          regions: [
            { id: 20, name: "Left" },
            { id: 21, name: "Right" },
          ],
        },
      ],
    };

    const options = ruleOptions(source, sourceOptions(source, rowsAt(body, source.path)), {
      page: 1,
      taken: 21,
    });

    expect(options.map(({ value, hidden, disabled }) => ({ value, hidden, disabled }))).toEqual([
      { value: 10, hidden: true, disabled: false },
      { value: 20, hidden: undefined, disabled: false },
      { value: 21, hidden: undefined, disabled: true },
    ]);
  });
});
