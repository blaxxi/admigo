import { describe, expect, it } from "vitest";
import { AdminError } from "../../src/errors.js";
import { parseConfigOverrides } from "../../src/config/parse.js";
import { resolveConfig } from "../../src/config/resolve.js";
import { createQuery } from "../../src/query/create.js";
import { validateConfig } from "../../src/config/validate/index.js";
import type { SavedView } from "../../src/model/index.js";
import { makeCatalog, makeField, makeGenerated, makeResource } from "../factories.js";

const RESOURCE = "products";
const VIEW_ID = "cheap";

const resource = makeResource({
  name: RESOURCE,
  fields: [
    makeField({ name: "id", type: "integer" }),
    makeField({ name: "title" }),
    makeField({ name: "price", type: "money" }),
  ],
});

function makeView(overrides: Partial<SavedView> = {}): SavedView {
  return {
    id: VIEW_ID,
    resource: RESOURCE,
    name: "Cheap",
    scope: "global",
    query: createQuery({ filters: [{ field: "price", op: "lt", value: 10 }] }),
    columns: ["title", "price"],
    ...overrides,
  };
}

function overridesWith(views: unknown) {
  return { resources: { [RESOURCE]: { views } } };
}

function viewIssues(views: readonly SavedView[]) {
  return validateConfig(makeCatalog([{ ...resource, views }]));
}

describe("view config parsing", () => {
  it("should_parse_views_when_scope_is_global", () => {
    const view = makeView({ isDefault: true });

    const parsed = parseConfigOverrides(overridesWith([view]));

    expect(parsed.resources?.[RESOURCE]).toEqual({ views: [view] });
  });

  it("should_keep_existing_overrides_valid_when_views_absent", () => {
    expect(() =>
      resolveConfig(makeGenerated(), { resources: { [RESOURCE]: { label: "P" } } }),
    ).not.toThrow();
  });

  it.each(["user", "role"] as const)("should_reject_view_when_scope_is_%s", (scope) => {
    const input = overridesWith([makeView({ scope })]);

    expect(() => resolveConfig(makeGenerated(), input)).toThrow(AdminError);
    expect(() => resolveConfig(makeGenerated(), input)).toThrow(/views\.0\.scope/);
  });

  it("should_reject_view_when_filter_op_unknown", () => {
    const query = {
      filters: [{ field: "price", op: "like", value: 1 }],
      sort: [],
      page: { kind: "offset", page: 1, perPage: 25 },
    };

    expect(() => resolveConfig(makeGenerated(), overridesWith([{ ...makeView(), query }]))).toThrow(
      /views\.0\.query\.filters\.0\.op/,
    );
  });

  it("should_reject_view_when_page_size_not_positive", () => {
    const query = { filters: [], sort: [], page: { kind: "offset", page: 1, perPage: 0 } };

    expect(() => resolveConfig(makeGenerated(), overridesWith([{ ...makeView(), query }]))).toThrow(
      /views\.0\.query\.page/,
    );
  });

  it("should_reject_view_when_unknown_key_present", () => {
    expect(() =>
      resolveConfig(makeGenerated(), overridesWith([{ ...makeView(), extra: 1 }])),
    ).toThrow(AdminError);
  });
});

describe("validateConfig for views", () => {
  it("should_report_nothing_when_views_are_valid", () => {
    expect(viewIssues([makeView()])).toEqual([]);
  });

  it("should_report_filter_field_when_unknown", () => {
    const view = makeView({
      query: createQuery({ filters: [{ field: "ghost", op: "eq", value: 1 }] }),
    });

    expect(viewIssues([view])).toEqual([
      {
        resource: RESOURCE,
        field: "",
        path: `resources.${RESOURCE}.views.${VIEW_ID}.query.filters[0].field`,
        code: "view.unknownFilterField",
        message: 'View filter references unknown field "ghost"',
      },
    ]);
  });

  it("should_report_filter_op_when_unknown", () => {
    const query = {
      ...createQuery(),
      filters: [{ field: "price", op: "like", value: 1 }],
    } as unknown as SavedView["query"];

    const issues = viewIssues([makeView({ query })]);

    expect(issues.map((i) => i.path)).toEqual([
      `resources.${RESOURCE}.views.${VIEW_ID}.query.filters[0].op`,
    ]);
  });

  it("should_report_sort_field_when_unknown", () => {
    const view = makeView({
      query: createQuery({ sort: [{ field: "ghost", dir: "asc" }] }),
    });

    expect(viewIssues([view]).map((i) => i.path)).toEqual([
      `resources.${RESOURCE}.views.${VIEW_ID}.query.sort[0].field`,
    ]);
  });

  it("should_reject_view_sort_on_unsortable_field", () => {
    const fields = resource.fields.map((f) => ({ ...f, sortable: f.name !== "title" }));
    const view = makeView({ query: createQuery({ sort: [{ field: "title", dir: "asc" }] }) });

    const issues = validateConfig(makeCatalog([{ ...resource, fields, views: [view] }]));

    expect(issues.map((i) => [i.code, i.path])).toEqual([
      ["view.unsortableSortField", `resources.${RESOURCE}.views.${VIEW_ID}.query.sort[0].field`],
    ]);
  });

  it("should_accept_view_sort_when_sortability_is_unknown", () => {
    const view = makeView({ query: createQuery({ sort: [{ field: "title", dir: "asc" }] }) });

    expect(viewIssues([view])).toEqual([]);
  });

  it("should_reject_view_filter_when_field_lacks_the_operator", () => {
    const fields = resource.fields.map((f) => ({ ...f, filterOps: ["eq" as const] }));

    const issues = validateConfig(makeCatalog([{ ...resource, fields, views: [makeView()] }]));

    expect(issues.map((i) => [i.code, i.path])).toEqual([
      [
        "view.unsupportedFilterOperator",
        `resources.${RESOURCE}.views.${VIEW_ID}.query.filters[0].op`,
      ],
    ]);
  });

  it("should_report_column_when_unknown", () => {
    const issues = viewIssues([makeView({ columns: ["title", "ghost"] })]);

    expect(issues).toEqual([
      {
        resource: RESOURCE,
        field: "",
        path: `resources.${RESOURCE}.views.${VIEW_ID}.columns[1]`,
        code: "view.unknownColumn",
        message: 'View column references unknown field "ghost"',
      },
    ]);
  });

  it("should_report_duplicate_id_when_two_views_share_it", () => {
    const issues = viewIssues([makeView(), makeView({ name: "Again" })]);

    expect(issues).toEqual([
      {
        resource: RESOURCE,
        field: "",
        path: `resources.${RESOURCE}.views.${VIEW_ID}`,
        code: "view.duplicateId",
        message: `Duplicate view id "${VIEW_ID}"`,
      },
    ]);
  });

  it("should_report_filter_when_in_list_is_a_single_empty_string", () => {
    const view = makeView({
      query: createQuery({ filters: [{ field: "title", op: "in", value: [""] }] }),
    });

    expect(viewIssues([view]).map((i) => i.path)).toEqual([
      `resources.${RESOURCE}.views.${VIEW_ID}.query.filters[0].value`,
    ]);
  });

  it("should_accept_is_null_filter_when_field_is_image_and_flag_other_ops", () => {
    const withImage = makeResource({
      name: RESOURCE,
      fields: [makeField({ name: "photo", type: "image" })],
    });
    const filtersOf = (op: "isNull" | "eq", value: unknown) =>
      makeView({
        columns: undefined,
        query: createQuery({ filters: [{ field: "photo", op, value }] }),
      });

    const run = (view: SavedView) => validateConfig(makeCatalog([{ ...withImage, views: [view] }]));

    expect(run(filtersOf("isNull", true))).toEqual([]);
    expect(run(filtersOf("eq", "x"))).toHaveLength(1);
  });

  it("should_report_every_extra_default_when_several_views_are_default", () => {
    const issues = viewIssues([
      makeView({ id: "a", isDefault: true }),
      makeView({ id: "b", isDefault: true }),
      makeView({ id: "c", isDefault: true }),
    ]);

    expect(issues.map((i) => i.path)).toEqual([
      `resources.${RESOURCE}.views.b.isDefault`,
      `resources.${RESOURCE}.views.c.isDefault`,
    ]);
  });

  it("should_report_filter_when_field_type_is_not_filterable", () => {
    const withJson = makeResource({
      name: RESOURCE,
      fields: [makeField({ name: "meta", type: "json" })],
    });
    const view = makeView({
      query: createQuery({ filters: [{ field: "meta", op: "contains", value: "x" }] }),
      columns: undefined,
    });

    const issues = validateConfig(makeCatalog([{ ...withJson, views: [view] }]));

    expect(issues.map((i) => i.path)).toEqual([
      `resources.${RESOURCE}.views.${VIEW_ID}.query.filters[0].value`,
    ]);
  });

  it.each([
    ["price", "eq", "cheap"],
    ["price", "eq", null],
    ["id", "in", [1, 1.5]],
    ["price", "isNull", "yes"],
  ] as const)(
    "should_report_filter_value_when_%s_%s_value_cannot_be_decoded",
    (field, op, value) => {
      const view = makeView({
        query: createQuery({ filters: [{ field, op, value }] }),
      });

      expect(viewIssues([view]).map((i) => i.path)).toEqual([
        `resources.${RESOURCE}.views.${VIEW_ID}.query.filters[0].value`,
      ]);
    },
  );

  it("should_accept_filter_values_that_decode_for_their_field", () => {
    const view = makeView({
      query: createQuery({
        filters: [
          { field: "price", op: "gte", value: 9.5 },
          { field: "id", op: "in", value: [] },
          { field: "title", op: "contains", value: "lamp" },
        ],
      }),
    });

    expect(viewIssues([view])).toEqual([]);
  });

  it("should_report_resource_mismatch_when_view_names_another_resource", () => {
    const issues = viewIssues([makeView({ resource: "orders" })]);

    expect(issues.map((i) => i.path)).toEqual([`resources.${RESOURCE}.views.${VIEW_ID}.resource`]);
  });

  it("should_report_unknown_override_when_views_attached_to_missing_resource", () => {
    const issues = validateConfig(makeCatalog([resource]), {
      overrides: {
        resources: {
          ghosts: { views: [makeView({ resource: "ghosts" })] },
        },
      },
    });

    expect(issues.map((i) => i.path)).toEqual(["resources.ghosts"]);
  });
});
