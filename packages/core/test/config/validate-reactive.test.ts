import { describe, expect, it } from "vitest";
import { parseGeneratedConfig } from "../../src/config/parse.js";
import type { FieldDef } from "../../src/model/index.js";
import { validateConfig } from "../../src/config/validate/index.js";
import {
  makeCatalog,
  makeField,
  makeGenerated,
  makeOperation,
  makeResource,
} from "../factories.js";

const RESOURCE = "orders";
const OPERATION_ID = "orders.quote";
const MAX_DEBOUNCE_MS = 5000;
const DEBOUNCE_MS = 300;
const MAX_ACYCLIC_VALIDATION_MS = 200;

function resourceOf(...fields: FieldDef[]) {
  return makeResource({ name: RESOURCE, fields });
}

function parseField(field: Record<string, unknown>) {
  const base = makeField({ name: "a" });
  return parseGeneratedConfig(
    makeGenerated({ resources: [resourceOf({ ...base, ...field } as FieldDef)] }),
  );
}

function computeOn(dependsOn: string[], sets: string[]): FieldDef["computeOn"] {
  return { operationId: OPERATION_ID, dependsOn, sets };
}

const quoteOperation = makeOperation({ id: OPERATION_ID });

describe("reactive field schema", () => {
  it.each([["change"], ["blur"], [{ debounceMs: DEBOUNCE_MS }], [{ debounceMs: 0 }]])(
    "should_parse_live_when_value_is_%j",
    (live) => {
      const config = parseField({ live });

      expect(config.resources[0]?.fields[0]?.live).toEqual(live);
    },
  );

  it.each([
    [{ debounceMs: -1 }],
    [{ debounceMs: MAX_DEBOUNCE_MS + 1 }],
    [{ debounceMs: 1.5 }],
    [{ debounceMs: 10, extra: true }],
    ["input"],
  ])("should_reject_live_when_value_is_%j", (live) => {
    expect(() => parseField({ live })).toThrow(/live/);
  });

  it("should_parse_compute_on_when_declaration_is_valid", () => {
    const declaration = computeOn(["b", "c"], ["a"]);

    const config = parseField({ computeOn: declaration });

    expect(config.resources[0]?.fields[0]?.computeOn).toEqual(declaration);
  });

  it.each([
    ["empty operation id", { operationId: "", dependsOn: ["b"], sets: ["a"] }],
    ["empty dependsOn", { operationId: OPERATION_ID, dependsOn: [], sets: ["a"] }],
    ["empty sets", { operationId: OPERATION_ID, dependsOn: ["b"], sets: [] }],
    ["duplicate dependsOn", { operationId: OPERATION_ID, dependsOn: ["b", "b"], sets: ["a"] }],
    ["duplicate sets", { operationId: OPERATION_ID, dependsOn: ["b"], sets: ["a", "a"] }],
    ["extra key", { operationId: OPERATION_ID, dependsOn: ["b"], sets: ["a"], extra: 1 }],
  ])("should_reject_compute_on_when_%s", (_name, declaration) => {
    expect(() => parseField({ computeOn: declaration })).toThrow(/computeOn/);
  });

  it.each([
    [{ kind: "resource", resource: "x", labelField: "n", search: true, preload: true }],
    [{ kind: "operation", operationId: "o", valueField: "v", labelField: "n", preload: false }],
  ])("should_parse_search_and_preload_when_source_is_%j", (options) => {
    const config = parseField({ options });

    expect(config.resources[0]?.fields[0]?.options).toEqual(options);
  });

  it("should_reject_search_when_source_is_static", () => {
    expect(() => parseField({ options: { kind: "static", options: [], search: true } })).toThrow();
  });
});

describe("validateConfig reactive declarations", () => {
  it("should_return_empty_when_declarations_are_valid", () => {
    const resources = [
      resourceOf(
        makeField({ name: "price", live: "blur" }),
        makeField({ name: "qty", live: { debounceMs: DEBOUNCE_MS } }),
        makeField({ name: "total", computeOn: computeOn(["price", "qty"], ["tax"]) }),
        makeField({ name: "tax" }),
      ),
    ];

    expect(validateConfig(makeCatalog(resources, [quoteOperation]))).toEqual([]);
  });

  it("should_report_unknown_depends_on_field_when_computing", () => {
    const resources = [
      resourceOf(
        makeField({ name: "a", computeOn: computeOn(["ghost"], ["b"]) }),
        makeField({ name: "b" }),
      ),
    ];

    const issues = validateConfig(makeCatalog(resources, [quoteOperation]));

    expect(issues).toEqual([
      {
        resource: RESOURCE,
        field: "a",
        path: `resources.${RESOURCE}.fields.a.computeOn.dependsOn`,
        code: "computeOn.unknownDependency",
        message: 'computeOn dependsOn references unknown field "ghost"',
      },
    ]);
  });

  it("should_report_unknown_sets_field_when_computing", () => {
    const resources = [
      resourceOf(
        makeField({ name: "a", computeOn: computeOn(["a2"], ["ghost"]) }),
        makeField({ name: "a2" }),
      ),
    ];

    const issues = validateConfig(makeCatalog(resources, [quoteOperation]));

    expect(issues).toEqual([
      {
        resource: RESOURCE,
        field: "a",
        path: `resources.${RESOURCE}.fields.a.computeOn.sets`,
        code: "computeOn.unknownTarget",
        message: 'computeOn sets references unknown field "ghost"',
      },
    ]);
  });

  it("should_report_read_only_target_when_sets_includes_read_only_field", () => {
    const resources = [
      resourceOf(
        makeField({ name: "a", computeOn: computeOn(["b"], ["id"]) }),
        makeField({ name: "b" }),
        makeField({ name: "id", readOnly: true }),
      ),
    ];

    const issues = validateConfig(makeCatalog(resources, [quoteOperation]));

    expect(issues).toEqual([
      {
        resource: RESOURCE,
        field: "a",
        path: `resources.${RESOURCE}.fields.a.computeOn.sets`,
        code: "computeOn.readOnlyTarget",
        message: 'computeOn sets includes read-only field "id"',
      },
    ]);
  });

  it("should_report_unknown_operation_when_compute_on_references_missing_operation", () => {
    const resources = [
      resourceOf(
        makeField({ name: "a", computeOn: computeOn(["b"], ["c"]) }),
        makeField({ name: "b" }),
        makeField({ name: "c" }),
      ),
    ];

    const issues = validateConfig(makeCatalog(resources, []));

    expect(issues).toEqual([
      {
        resource: RESOURCE,
        field: "a",
        path: `resources.${RESOURCE}.fields.a.computeOn.operationId`,
        code: "computeOn.unknownOperation",
        message: `computeOn references unknown operation "${OPERATION_ID}"`,
      },
    ]);
  });

  it("should_report_self_dependency_when_depends_on_lists_the_field", () => {
    const resources = [
      resourceOf(
        makeField({ name: "a", computeOn: computeOn(["a"], ["b"]) }),
        makeField({ name: "b" }),
      ),
    ];

    const issues = validateConfig(makeCatalog(resources, [quoteOperation]));

    expect(issues).toEqual([
      {
        resource: RESOURCE,
        field: "a",
        path: `resources.${RESOURCE}.fields.a.computeOn.dependsOn`,
        code: "computeOn.selfDependency",
        message: 'computeOn dependsOn lists the field itself "a"',
      },
    ]);
  });

  it.each([[-1], [MAX_DEBOUNCE_MS + 1], [1.5]])(
    "should_report_debounce_when_value_is_%s",
    (debounceMs) => {
      const resources = [resourceOf(makeField({ name: "a", live: { debounceMs } }))];

      const issues = validateConfig(makeCatalog(resources));

      expect(issues).toEqual([
        {
          resource: RESOURCE,
          field: "a",
          path: `resources.${RESOURCE}.fields.a.live.debounceMs`,
          code: "live.invalidDebounce",
          message: `debounceMs must be an integer between 0 and ${MAX_DEBOUNCE_MS}`,
        },
      ]);
    },
  );

  it("should_return_empty_when_dependencies_form_a_chain", () => {
    const resources = [
      resourceOf(
        makeField({ name: "a", computeOn: computeOn(["x"], ["y"]) }),
        makeField({ name: "b", computeOn: computeOn(["y"], ["z"]) }),
        makeField({ name: "x" }),
        makeField({ name: "y" }),
        makeField({ name: "z" }),
      ),
    ];

    expect(validateConfig(makeCatalog(resources, [quoteOperation]))).toEqual([]);
  });

  it("should_report_cycle_once_when_compute_on_declarations_feed_each_other", () => {
    const resources = [
      resourceOf(
        makeField({ name: "a", computeOn: computeOn(["y"], ["x"]) }),
        makeField({ name: "b", computeOn: computeOn(["x"], ["y"]) }),
        makeField({ name: "x" }),
        makeField({ name: "y" }),
      ),
    ];

    const issues = validateConfig(makeCatalog(resources, [quoteOperation]));

    expect(issues).toEqual([
      {
        resource: RESOURCE,
        field: "b",
        path: `resources.${RESOURCE}.fields.b.computeOn`,
        code: "reactive.cycle",
        message: "Reactive dependency cycle: x → y → x",
      },
    ]);
  });

  it("should_report_cycle_once_when_option_depends_on_closes_a_compute_on_path", () => {
    const resources = [
      resourceOf(
        makeField({ name: "a", computeOn: computeOn(["b"], ["c"]) }),
        makeField({
          name: "b",
          options: {
            kind: "resource",
            resource: RESOURCE,
            labelField: "a",
            dependsOn: { field: "c", filterField: "a" },
          },
        }),
        makeField({ name: "c" }),
      ),
    ];

    const issues = validateConfig(makeCatalog(resources, [quoteOperation]));

    expect(issues).toEqual([
      {
        resource: RESOURCE,
        field: "a",
        path: `resources.${RESOURCE}.fields.a.computeOn`,
        code: "reactive.cycle",
        message: "Reactive dependency cycle: b → c → b",
      },
    ]);
  });

  it("should_report_cycle_on_options_path_when_source_depends_on_itself", () => {
    const resources = [
      resourceOf(
        makeField({
          name: "a",
          options: {
            kind: "operation",
            operationId: OPERATION_ID,
            valueField: "id",
            labelField: "name",
            dependsOn: { field: "a", param: "p" },
          },
        }),
      ),
    ];
    const operation = makeOperation({
      id: OPERATION_ID,
      params: [{ name: "p", in: "query", required: false, field: makeField({ name: "p" }) }],
    });

    const issues = validateConfig(makeCatalog(resources, [operation]));

    expect(issues).toEqual([
      {
        resource: RESOURCE,
        field: "a",
        path: `resources.${RESOURCE}.fields.a.options.dependsOn`,
        code: "reactive.cycle",
        message: "Reactive dependency cycle: a → a",
      },
    ]);
  });

  it("should_report_each_cycle_once_when_two_cycles_are_disjoint", () => {
    const resources = [
      resourceOf(
        makeField({ name: "o1", computeOn: computeOn(["a"], ["b"]) }),
        makeField({ name: "o2", computeOn: computeOn(["b"], ["a"]) }),
        makeField({ name: "o3", computeOn: computeOn(["c"], ["d"]) }),
        makeField({ name: "o4", computeOn: computeOn(["d"], ["c"]) }),
        makeField({ name: "a" }),
        makeField({ name: "b" }),
        makeField({ name: "c" }),
        makeField({ name: "d" }),
      ),
    ];

    const messages = validateConfig(makeCatalog(resources, [quoteOperation])).map((i) => i.message);

    expect(messages).toEqual([
      "Reactive dependency cycle: a → b → a",
      "Reactive dependency cycle: c → d → c",
    ]);
  });

  it("should_report_single_issue_from_smallest_node_when_three_node_cycle_is_declared_in_reverse", () => {
    const resources = [
      resourceOf(
        makeField({ name: "o1", computeOn: computeOn(["c"], ["a"]) }),
        makeField({ name: "o2", computeOn: computeOn(["b"], ["c"]) }),
        makeField({ name: "o3", computeOn: computeOn(["a"], ["b"]) }),
        makeField({ name: "a" }),
        makeField({ name: "b" }),
        makeField({ name: "c" }),
      ),
    ];

    const issues = validateConfig(makeCatalog(resources, [quoteOperation]));

    expect(issues).toEqual([
      {
        resource: RESOURCE,
        field: "o3",
        path: `resources.${RESOURCE}.fields.o3.computeOn`,
        code: "reactive.cycle",
        message: "Reactive dependency cycle: a → b → c → a",
      },
    ]);
  });

  it("should_report_self_cycle_when_sets_contains_a_dependency", () => {
    const resources = [
      resourceOf(
        makeField({ name: "o", computeOn: computeOn(["a"], ["a"]) }),
        makeField({ name: "a" }),
      ),
    ];

    const messages = validateConfig(makeCatalog(resources, [quoteOperation])).map((i) => i.message);

    expect(messages).toEqual(["Reactive dependency cycle: a → a"]);
  });

  it("should_not_report_cycle_when_self_dependency_is_already_reported", () => {
    const resources = [resourceOf(makeField({ name: "a", computeOn: computeOn(["a"], ["a"]) }))];

    const messages = validateConfig(makeCatalog(resources, [quoteOperation])).map((i) => i.message);

    expect(messages).toEqual(['computeOn dependsOn lists the field itself "a"']);
  });

  it("should_return_quickly_when_acyclic_graph_is_wide_and_layered", () => {
    const layers = 22;
    const width = 2;
    const name = (layer: number, index: number) => `f${layer}_${index}`;
    const layerNames = (layer: number) => Array.from({ length: width }, (_, i) => name(layer, i));
    const owners = Array.from({ length: layers - 1 }, (_, layer) =>
      makeField({
        name: `owner${layer}`,
        computeOn: computeOn(layerNames(layer), layerNames(layer + 1)),
      }),
    );
    const members = Array.from({ length: layers }, (_, layer) => layerNames(layer)).flat();
    const resources = [resourceOf(...owners, ...members.map((n) => makeField({ name: n })))];
    const started = performance.now();

    const issues = validateConfig(makeCatalog(resources, [quoteOperation]));

    expect(issues).toEqual([]);
    expect(performance.now() - started).toBeLessThan(MAX_ACYCLIC_VALIDATION_MS);
  });

  it("should_report_one_cycle_quickly_when_component_is_a_dense_graph", () => {
    const names = Array.from({ length: 8 }, (_, i) => `d${i}`);
    const resources = [
      resourceOf(
        makeField({ name: "owner", computeOn: computeOn(names, names) }),
        ...names.map((n) => makeField({ name: n })),
      ),
    ];
    const started = performance.now();

    const issues = validateConfig(makeCatalog(resources, [quoteOperation]));

    expect(issues.map((i) => i.message)).toEqual(["Reactive dependency cycle: d0 → d0"]);
    expect(performance.now() - started).toBeLessThan(MAX_ACYCLIC_VALIDATION_MS);
  });

  it("should_report_shortest_cycle_from_smallest_node_when_component_has_many_cycles", () => {
    const resources = [
      resourceOf(
        makeField({ name: "o1", computeOn: computeOn(["a"], ["b"]) }),
        makeField({ name: "o2", computeOn: computeOn(["b"], ["c"]) }),
        makeField({ name: "o3", computeOn: computeOn(["c"], ["a"]) }),
        makeField({ name: "o4", computeOn: computeOn(["b"], ["a"]) }),
        makeField({ name: "a" }),
        makeField({ name: "b" }),
        makeField({ name: "c" }),
      ),
    ];

    const issues = validateConfig(makeCatalog(resources, [quoteOperation]));

    expect(issues.map((i) => i.message)).toEqual(["Reactive dependency cycle: a → b → a"]);
  });
});
