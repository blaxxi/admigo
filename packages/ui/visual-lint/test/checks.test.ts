import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ALL_PROBES } from "../audit.ts";
import { RULES } from "../shared.ts";
import { CRAWL_RULES } from "../site.ts";
import { MEANING_FIXTURES } from "./meaning-fixtures.ts";
import { documentOf, FIXTURES, OWNER_DEFECTS, PROBE_FIXTURES } from "./fixtures.ts";
import type { Fixture } from "./fixtures.ts";
import { lintProposals, lintRules } from "./harness.ts";

let browser: Browser;

beforeAll(async () => {
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser.close();
});

function caseName(fixture: Fixture, outcome: "report" | "pass"): string {
  const condition = outcome === "report" ? fixture.when : `the defect of ${fixture.when} is fixed`;
  return `should_${outcome}_${fixture.rule}_when_${condition.replaceAll(" ", "_")}`;
}

describe("sign-in pages", () => {
  it("should_not_ask_for_breadcrumbs_when_the_page_is_the_sign_in_screen", async () => {
    const signIn = documentOf("<main><h1>Sign in</h1></main>");

    const rules = await lintRules(browser, signIn, "structure.breadcrumbs", { pageKind: "auth" });

    expect(rules).not.toContain("structure.breadcrumbs");
  });
});

describe("visually hidden column headers", () => {
  const SR_ONLY =
    "position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0";
  const ROWS = Array.from(
    { length: 3 },
    (_, index) =>
      `<tr><td style="padding:8px;border-bottom:1px solid #ccc">Handbook ${String(index + 1)}</td><td style="padding:8px;border-bottom:1px solid #ccc;text-align:end">3 days</td></tr>`,
  ).join("");
  const HIDDEN_HEAD = documentOf(
    `<main style="display:block;width:600px"><table style="width:100%;border-collapse:collapse"><thead style="${SR_ONLY}"><tr><th style="text-align:start;border:1px solid #ccc;border-radius:6px">Item</th><th style="text-align:end">When</th></tr></thead><tbody>${ROWS}</tbody></table></main>`,
  );

  it.each(["table.cell-edge", "fill.table", "clip.border", "scroll.list"] as const)(
    "should_not_report_%s_when_the_column_headers_are_only_for_screen_readers",
    async (rule) => {
      const rules = await lintRules(browser, HIDDEN_HEAD, rule, {}, ALL_PROBES);

      expect(rules).not.toContain(rule);
    },
  );
});

describe("dialog fields", () => {
  it("should_not_report_void.form_when_a_segmented_control_fits_its_options", async () => {
    const dialog = documentOf(
      '<div role="dialog" aria-label="Adjust credit" style="box-sizing:border-box;width:448px;padding:16px"><form style="display:flex;flex-direction:column;gap:12px"><label style="display:flex;flex-direction:column">Amount<input style="box-sizing:border-box;width:100%;height:28px"></label><div data-slot="toggle-group" role="group" aria-label="Kind" style="display:flex;width:fit-content;border:1px solid #bbb"><button type="button">Adjustment</button><button type="button">Refund</button></div><button type="submit" style="align-self:flex-end">Save</button></form></div>',
    );

    const rules = await lintRules(browser, dialog, "void.form");

    expect(rules).not.toContain("void.form");
  });
});

describe("baseline group proposals", () => {
  const SEARCH =
    '<header style="display:flex;align-items:center;gap:8px;padding:8px"><button type="button" style="display:flex;align-items:center;gap:6px;height:28px;width:240px;padding:0 8px;font-size:14px;border:0;background:#f2f2f2"><span>Search…</span><kbd style="margin-inline-start:auto;font-size:11px;line-height:16px;padding:0 4px;border-radius:4px;background:#e0e0e0">⌘ K</kbd></button></header>';
  const DISPLAY =
    '<div style="display:flex;align-items:center;gap:8px;padding:8px"><button type="button" aria-haspopup="menu" style="display:flex;align-items:center;gap:6px;height:28px;padding:0 8px;font-size:14px;border:1px solid #ccc;background:#fff"><span>Display</span><span style="font-size:11px;line-height:16px;padding:0 4px;border-radius:999px;background:#eee">+11</span></button></div>';
  const VALUE =
    '<div style="display:flex;align-items:flex-start;gap:8px;padding:8px"><span style="font-size:28px;line-height:36px">$12,400</span><span style="font-size:12px;line-height:20px">per month</span></div>';

  const FACET =
    '<ul role="tree" aria-label="Category" style="list-style:none;padding:8px;width:220px"><li role="treeitem" aria-selected="false" style="display:flex;align-items:center;gap:6px;height:28px;font-size:14px"><span>Floor lamps</span><span style="margin-inline-start:auto;font-size:12px;line-height:16px">40</span></li></ul>';

  it.each([
    ["a_search_button_label_and_its_shortcut", SEARCH],
    ["a_menu_trigger_label_and_its_count", DISPLAY],
    ["a_tree_item_label_and_its_count", FACET],
  ])("should_not_propose_a_marker_when_the_row_is_%s", async (_, html) => {
    const proposals = await lintProposals(browser, documentOf(html), "baseline.group");

    expect(proposals).toEqual([]);
  });

  it.each([
    ["stands_alone", VALUE],
    ["sits_in_a_linked_card", `<a href="/plans/1" style="display:block">${VALUE}</a>`],
  ])("should_propose_a_marker_when_a_value_and_its_unit_differ_in_size_and_%s", async (_, html) => {
    const proposals = await lintProposals(browser, documentOf(html), "baseline.group");

    expect(proposals).toHaveLength(1);
  });
});

describe("separators in padded lines", () => {
  it("should_not_report_content.dangling-separator_when_a_padded_line_has_parts_before_the_dot", async () => {
    const drop = documentOf(
      '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-height:40px;padding:8px 12px;border:1px dashed #999;width:600px;font-size:14px"><span>Drop images here or</span><label>browse</label><span style="font-size:12px">· Images only</span></div>',
    );

    const rules = await lintRules(browser, drop, "content.dangling-separator");

    expect(rules).not.toContain("content.dangling-separator");
  });
});

describe("phone rows", () => {
  it("should_not_report_scale.control_when_a_cell_action_sits_in_a_phone_row", async () => {
    const card = documentOf(
      '<ul style="list-style:none;margin:0;padding:0;width:390px"><li data-slot="stacked-row" style="display:flex;padding:8px 16px"><div style="display:flex;flex-direction:column;gap:4px"><span>Dune: Wall lamp</span><span style="display:flex;gap:12px"><span>Pending</span><span style="display:flex;gap:8px"><button style="height:24px;padding:0 8px">Approve</button></span></span></div></li></ul>',
    );

    const rules = await lintRules(browser, card, "scale.control", { width: 390, height: 844 });

    expect(rules).not.toContain("scale.control");
  });
});

describe("card padding", () => {
  const FRAME = "border:1px solid #ddd;border-radius:8px;background:#fff";
  const PLACEHOLDER =
    '<div style="aspect-ratio:4/3;width:100%;border-radius:6px;background:#eee;display:flex;align-items:center;justify-content:center"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="currentColor"/></svg></div>';

  function galleryCard(padding: number): string {
    return documentOf(
      `<article data-slot="gallery-card" style="${FRAME};width:224px;padding:${String(padding)}px;display:flex;flex-direction:column;gap:12px">${PLACEHOLDER}<span>Ford F-150</span><span>Year from 2018</span></article>`,
    );
  }

  function dividedList(row: string): string {
    const item = (divider: string) =>
      `<li style="display:flex;gap:12px;padding:12px;border-radius:inherit;${row};${divider}"><span>Worker pool dry for canopy: none of the 12 workers are eligible right now</span></li>`;
    return documentOf(
      `<ul style="${FRAME};width:358px;margin:0;padding:0;list-style:none">${item("border-bottom:1px solid #ddd")}${item("")}</ul>`,
    );
  }

  it("should_not_report_scale.card-padding_when_a_card_opens_with_an_image_placeholder", async () => {
    const rules = await lintRules(browser, galleryCard(12), "scale.card-padding");

    expect(rules).not.toContain("scale.card-padding");
  });

  it("should_report_scale.card-padding_when_an_image_placeholder_sits_24px_in", async () => {
    const rules = await lintRules(browser, galleryCard(24), "scale.card-padding");

    expect(rules).toContain("scale.card-padding");
  });

  it("should_not_report_scale.card-padding_when_a_divided_list_row_wraps_to_two_lines", async () => {
    const rules = await lintRules(browser, dividedList(""), "scale.card-padding", {
      width: 390,
      height: 844,
    });

    expect(rules).not.toContain("scale.card-padding");
  });

  it("should_not_report_scale.card-padding_when_a_list_row_marks_its_edge_with_an_inset_line", async () => {
    const rules = await lintRules(
      browser,
      dividedList("box-shadow:inset 2px 0 0 0 #3355ff"),
      "scale.card-padding",
      { width: 390, height: 844 },
    );

    expect(rules).not.toContain("scale.card-padding");
  });
});

describe("full page states", () => {
  it("should_not_report_void.band_when_the_page_shows_only_a_not_found_state", async () => {
    const missing = documentOf(
      '<main style="display:flex;flex-direction:column;height:800px"><nav aria-label="Breadcrumb" style="height:44px">Guides / #47</nav><div style="flex:1;display:flex;align-items:center;justify-content:center"><div data-slot="error-state" style="display:flex;flex-direction:column;align-items:center;gap:8px;border-radius:12px;padding:24px"><span style="width:32px;height:32px;border-radius:999px;background:#eee;border:1px solid #ddd"></span><h2 style="margin:0;font-size:14px">Not found</h2><p style="margin:0">It may have been deleted or moved.</p><button>Back to list</button></div></div></main>',
    );

    const rules = await lintRules(browser, missing, "void.band");

    expect(rules).not.toContain("void.band");
  });
});

describe("dashboard rows", () => {
  it("should_not_report_data.media-without-picture_when_an_untitled_row_lists_a_comment_about_screenshots", async () => {
    const row = documentOf(
      '<main style="padding:16px"><section data-slot="dashboard-row" style="display:flex;gap:12px"><article style="padding:12px"><h3 style="margin:0">Recent comments</h3><ul><li>Added the screenshots from the review</li><li>Blocked on the API change</li></ul></article></section></main>',
    );

    const rules = await lintRules(browser, row, "data.media-without-picture");

    expect(rules).not.toContain("data.media-without-picture");
  });
});

describe("phone links", () => {
  it("should_not_report_name.bare-number_when_a_tel_link_shows_the_number_it_dials", async () => {
    const cell = documentOf(
      '<main style="padding:16px"><ul><li><a href="tel:+33732115446">+33 7 32 11 54 46</a></li></ul></main>',
    );

    const rules = await lintRules(browser, cell, "name.bare-number");

    expect(rules).not.toContain("name.bare-number");
  });

  it("should_report_name.bare-number_when_a_tel_link_shows_a_different_number", async () => {
    const cell = documentOf(
      '<main style="padding:16px"><ul><li><a href="tel:+33732115446">22</a></li></ul></main>',
    );

    const rules = await lintRules(browser, cell, "name.bare-number");

    expect(rules).toContain("name.bare-number");
  });
});

describe("list error states", () => {
  function failedList(above: string): string {
    return documentOf(
      `<main style="display:flex;flex-direction:column;height:800px;padding:16px;gap:12px"><header data-slot="page-header" style="display:flex;flex-direction:column;gap:8px"><nav aria-label="Breadcrumb">Admin / Hotel weeks</nav><h1 style="margin:0;font-size:20px">Hotel weeks</h1></header>${above}<div data-slot="list-error" style="flex:1;display:flex;align-items:center;justify-content:center"><div data-slot="empty" style="display:flex;flex-direction:column;align-items:center;gap:8px;border:1px dashed #ddd;border-radius:12px;padding:24px"><h2 style="margin:0;font-size:14px">Couldn't load</h2><p style="margin:0">The server did not answer.</p><button>Try again</button></div></div></main>`,
    );
  }

  it("should_not_report_void.band_when_a_titled_list_shows_its_error_state", async () => {
    const rules = await lintRules(browser, failedList(""), "void.band");

    expect(rules).not.toContain("void.band");
  });

  it("should_report_void.band_when_a_blank_band_sits_above_tiles_over_an_error_state", async () => {
    const tiles = `<div style="height:120px"></div><div style="display:flex;gap:12px"><div data-slot="card" style="border:1px solid #ddd;border-radius:12px;padding:12px;width:200px"><span>Open</span></div></div>`;

    const rules = await lintRules(browser, failedList(tiles), "void.band");

    expect(rules).toContain("void.band");
  });
});

describe("user card", () => {
  it("should_not_report_sidebar.user-card_when_the_session_knows_only_a_name", async () => {
    const card = documentOf(
      '<div data-slot="sidebar" data-state="expanded"><div data-slot="sidebar-footer"><button data-name-only style="height:auto;display:flex;gap:8px;align-items:center"><span data-slot="avatar" style="width:24px;height:24px;border-radius:50%;background:#ddd"></span><span>admin</span></button></div></div>',
    );

    const rules = await lintRules(browser, card, "sidebar.user-card");

    expect(rules).not.toContain("sidebar.user-card");
  });
});

describe("static checks", () => {
  describe.each([...FIXTURES, ...MEANING_FIXTURES])("$rule: $when", (fixture) => {
    it(caseName(fixture, "report"), async () => {
      const rules = await lintRules(browser, fixture.bad, fixture.rule, fixture.view);

      expect(rules).toContain(fixture.rule);
    });

    it(caseName(fixture, "pass"), async () => {
      const rules = await lintRules(browser, fixture.good, fixture.rule, fixture.view);

      expect(rules).not.toContain(fixture.rule);
    });
  });
});

describe("interactive probes", () => {
  describe.each(PROBE_FIXTURES)("$rule: $when", (fixture) => {
    it(caseName(fixture, "report"), async () => {
      const rules = await lintRules(browser, fixture.bad, fixture.rule, fixture.view, ALL_PROBES);

      expect(rules).toContain(fixture.rule);
    });

    it(caseName(fixture, "pass"), async () => {
      const rules = await lintRules(browser, fixture.good, fixture.rule, fixture.view, ALL_PROBES);

      expect(rules).not.toContain(fixture.rule);
    });
  });
});

describe("coverage", () => {
  it("should_cover_every_owner_defect_when_fixtures_are_tagged", () => {
    const covered = new Set([...FIXTURES, ...PROBE_FIXTURES].flatMap((fixture) => fixture.defects));

    expect(OWNER_DEFECTS.filter((defect) => !covered.has(defect))).toEqual([]);
  });

  it("should_prove_every_rule_when_fixtures_are_listed", () => {
    const proven = new Set<string>([
      ...[...FIXTURES, ...MEANING_FIXTURES, ...PROBE_FIXTURES].map((fixture) => fixture.rule),
      ...CRAWL_RULES,
    ]);

    expect(Object.keys(RULES).filter((rule) => !proven.has(rule))).toEqual([]);
  });
});
