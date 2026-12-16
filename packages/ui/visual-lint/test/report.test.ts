import { describe, expect, it } from "vitest";
import { applyAllowlist, parseAllowlist, renderMarkdown, renderSummary } from "../report.ts";
import type { Occurrence, Report } from "../report.ts";

function occurrence(overrides: Partial<Occurrence> = {}): Occurrence {
  return {
    id: "v1",
    rule: "scale.control",
    message: "Control is 48px high, the scale is 28–32px",
    selector: 'div[data-slot="sidebar-footer"] > button',
    rect: { x: 10, y: 20, width: 200, height: 48 },
    route: "/orders",
    url: "http://localhost:5173/orders",
    viewport: "1440x900",
    scheme: "light",
    sidebar: "expanded",
    ...overrides,
  };
}

function report(overrides: Partial<Report> = {}): Report {
  return {
    generatedAt: "2026-11-12T10:00:00.000Z",
    baseUrl: "http://localhost:5173",
    routes: [{ path: "/orders", kind: "list" }],
    combos: ["1440x900 light expanded"],
    violations: [occurrence()],
    allowed: [],
    unusedAllowlist: [],
    proposals: [],
    errors: [],
    ...overrides,
  };
}

describe("parseAllowlist", () => {
  it("should_reject_an_entry_when_the_reason_is_missing", () => {
    expect(() => parseAllowlist([{ rule: "scale.control" }])).toThrow(/reason/);
  });

  it("should_reject_an_entry_when_the_rule_is_unknown", () => {
    expect(() => parseAllowlist([{ rule: "made.up", reason: "x" }])).toThrow(/made\.up/);
  });

  it("should_reject_the_file_when_it_is_not_a_list", () => {
    expect(() => parseAllowlist({ rule: "scale.control" })).toThrow(/list/);
  });

  it("should_keep_the_optional_filters_when_they_are_strings", () => {
    const entries = parseAllowlist([
      { rule: "scale.control", selector: "sidebar-footer", route: "/orders", reason: "User card" },
    ]);

    expect(entries).toEqual([
      { rule: "scale.control", selector: "sidebar-footer", route: "/orders", reason: "User card" },
    ]);
  });
});

describe("applyAllowlist", () => {
  it("should_move_a_violation_to_allowed_when_an_entry_matches", () => {
    const entries = parseAllowlist([
      { rule: "scale.control", selector: "sidebar-footer", reason: "User card is 48px by design" },
    ]);

    const result = applyAllowlist([occurrence()], entries);

    expect(result.violations).toEqual([]);
    expect(result.allowed.map((item) => item.reason)).toEqual(["User card is 48px by design"]);
    expect(result.unused).toEqual([]);
  });

  it("should_match_selectors_by_pattern_when_the_entry_is_a_regex", () => {
    const entries = parseAllowlist([
      { rule: "scale.control", selector: '/footer"\\] > button$/', reason: "User card" },
    ]);

    expect(applyAllowlist([occurrence()], entries).violations).toEqual([]);
  });

  it("should_keep_a_violation_when_a_filter_differs", () => {
    const entries = parseAllowlist([
      { rule: "scale.control", viewport: "390x844", reason: "Phone layout" },
    ]);

    const result = applyAllowlist([occurrence()], entries);

    expect(result.violations).toHaveLength(1);
    expect(result.unused).toEqual(entries);
  });
});

describe("renderMarkdown", () => {
  it("should_group_violations_by_route_and_view_when_rendering", () => {
    const markdown = renderMarkdown(
      report({
        violations: [
          occurrence({ screenshot: "screenshots/v1.png" }),
          occurrence({
            id: "v2",
            scheme: "dark",
            rule: "overflow.text",
            message: "Text overflows",
          }),
        ],
      }),
    );

    expect(markdown).toContain("## /orders (list)");
    expect(markdown).toContain("### 1440x900 · light · sidebar expanded");
    expect(markdown).toContain("### 1440x900 · dark · sidebar expanded");
    expect(markdown).toContain("![v1](screenshots/v1.png)");
    expect(markdown).toContain("| scale.control | 1 |");
  });

  it("should_collapse_repeated_hits_of_a_rule_when_a_view_has_many", () => {
    const many = Array.from({ length: 8 }, (_, index) =>
      occurrence({ id: `v${index + 1}`, rule: "overflow.avatar", message: `Initials ${index}` }),
    );

    const markdown = renderMarkdown(report({ violations: many }));

    expect(markdown).toContain("Initials 4");
    expect(markdown).not.toContain("Initials 5");
    expect(markdown).toContain("and 3 more like these");
  });

  it("should_state_a_clean_run_when_there_are_no_violations", () => {
    expect(renderMarkdown(report({ violations: [] }))).toContain("No violations");
  });

  it("should_list_allowed_items_with_their_reason_when_entries_matched", () => {
    const markdown = renderMarkdown(
      report({ violations: [], allowed: [{ ...occurrence(), reason: "User card" }] }),
    );

    expect(markdown).toContain("User card");
  });
});

describe("renderSummary", () => {
  it("should_list_each_rule_with_its_fix_and_where_it_happened", () => {
    const lines = renderSummary(report());

    expect(lines).toContain("scale.control (1): Control height outside the scale");
    expect(lines).toContain(
      "  Fix: Keep controls 28–32px high (28–44px under a coarse pointer, where the shared controls grow to 40px), or up to 48px for a two-line block such as a name over an email; remove custom heights and padding on buttons and inputs.",
    );
    expect(lines).toContain(
      '  /orders, 1440x900 · light · sidebar expanded: Control is 48px high, the scale is 28–32px (div[data-slot="sidebar-footer"] > button)',
    );
  });

  it("should_cap_the_places_listed_per_rule_when_a_rule_repeats", () => {
    const many = Array.from({ length: 8 }, (_, index) => occurrence({ id: `v${index}` }));

    const lines = renderSummary(report({ violations: many }), 3);

    expect(lines.filter((line) => line.startsWith("  /orders"))).toHaveLength(3);
    expect(lines).toContain("  and 5 more");
  });

  it("should_say_so_when_nothing_is_wrong", () => {
    const lines = renderSummary(report({ violations: [] }));

    expect(lines.at(-1)).toBe("No violations.");
  });

  it("should_list_errors_when_a_route_could_not_be_checked", () => {
    const lines = renderSummary(
      report({
        errors: [{ route: "/orders", combo: "1440x900 light expanded", message: "Timeout" }],
      }),
    );

    expect(lines).toContain("  /orders (1440x900 light expanded): Timeout");
    expect(lines[0]).toContain("1 violation, 1 route failed to load.");
  });

  it("should_count_violations_only_when_every_route_loaded", () => {
    const lines = renderSummary(report());

    expect(lines[0]).toMatch(/: 1 violation\.$/);
  });
});

describe("renderMarkdown fixes", () => {
  it("should_show_the_fix_beside_each_rule_in_the_summary", () => {
    expect(renderMarkdown(report())).toContain("Keep controls 28–32px high");
  });
});
