import { describe, expect, it } from "vitest";
import {
  contentWidth,
  crowdColumns,
  fitColumns,
  idealWidth,
  layoutColumns,
  percentile90,
} from "../../src/widgets/resource-table/model/sizing";
import type { ColumnLayout } from "../../src/widgets/resource-table/model/sizing";

const SELECT = 40;
const CELL_PADDING = 16;

function sum(widths: Readonly<Record<string, number>>): number {
  return Object.values(widths).reduce((total, width) => total + width, SELECT);
}

function filled(layout: ColumnLayout): number {
  return sum(layout.widths) + layout.spare;
}

describe("column sizing", () => {
  it("should_take_the_90th_percentile_so_one_long_value_does_not_widen_a_column", () => {
    const contents = [60, 62, 64, 66, 68, 70, 72, 74, 76, 400];

    expect(percentile90(contents)).toBe(76);
  });

  it("should_clamp_the_ideal_to_the_kind_limits", () => {
    expect(idealWidth("date", 20, [30])).toBe(96);
    expect(idealWidth("money", 40, [300])).toBe(140);
    expect(idealWidth("primary", 40, [180])).toBe(196);
  });

  it("should_start_numbers_dates_and_statuses_at_their_content_and_give_all_spare_to_text", () => {
    const columns = [
      { id: "name", kind: "primary", ideal: 234, content: 300 },
      { id: "email", kind: "email", ideal: 232, content: 300 },
      { id: "status", kind: "status", ideal: 110, content: 96 },
      { id: "placed", kind: "date", ideal: 96, content: 90 },
      { id: "orders", kind: "number", ideal: 88, content: 72 },
    ] as const;
    const container = SELECT + 300 + 300 + 96 + 90 + 72 + 200;
    const layout = layoutColumns(columns, container, SELECT);

    expect(layout.widths).toMatchObject({ status: 96, placed: 90, orders: 72 });
    expect(layout.widths.name).toBe(400);
    expect(layout.widths.email).toBe(400);
    expect(layout.spare).toBe(0);
    expect(filled(layout)).toBe(container);
  });

  it("should_share_spare_width_by_content_length_without_any_cap", () => {
    const columns = [
      { id: "name", kind: "primary", ideal: 200, content: 300 },
      { id: "vehicle", kind: "relation", ideal: 120, content: 100 },
      { id: "speed", kind: "number", ideal: 88, content: 80 },
    ] as const;
    const extra = 800;
    const container = SELECT + 300 + 100 + 80 + extra;
    const layout = layoutColumns(columns, container, SELECT);

    expect(layout.widths).toEqual({ name: 300 + 600, vehicle: 100 + 200, speed: 80 });
    expect(layout.spare).toBe(0);
  });

  it("should_spread_spare_width_evenly_when_no_column_holds_text", () => {
    const columns = [
      { id: "month", kind: "date", ideal: 96, content: 96 },
      { id: "tasks", kind: "number", ideal: 100, content: 100 },
      { id: "comments", kind: "number", ideal: 100, content: 100 },
      { id: "changes", kind: "number", ideal: 110, content: 110 },
    ] as const;
    const container = 1152;
    const layout = layoutColumns(columns, container, SELECT);

    const blanks = columns.map((column) => (layout.widths[column.id] ?? 0) - column.content);
    expect(Math.max(...blanks) - Math.min(...blanks)).toBeLessThanOrEqual(1);
    expect(layout.spare).toBe(0);
    expect(filled(layout)).toBe(container);
  });

  it("should_fill_the_panel_exactly_when_spare_width_does_not_divide_evenly", () => {
    const columns = [
      { id: "a", kind: "text", ideal: 104, content: 101 },
      { id: "b", kind: "text", ideal: 104, content: 103 },
      { id: "c", kind: "text", ideal: 104, content: 107 },
    ] as const;
    const container = SELECT + 311 + 97;
    const layout = layoutColumns(columns, container, SELECT);

    expect(filled(layout)).toBe(container);
    expect(layout.spare).toBe(0);
  });

  it("should_shrink_secondary_text_before_the_title_when_the_content_overflows", () => {
    const columns = [
      { id: "name", kind: "primary", ideal: 234, content: 300 },
      { id: "email", kind: "email", ideal: 200, content: 300 },
      { id: "orders", kind: "number", ideal: 88, content: 72 },
    ] as const;
    const container = SELECT + 300 + 300 + 72 - 100;
    const layout = layoutColumns(columns, container, SELECT);

    expect(layout.widths).toEqual({ name: 300, email: 200, orders: 72 });
  });

  it("should_cut_the_widest_secondary_text_first_so_short_ones_stay_whole", () => {
    const columns = [
      { id: "name", kind: "primary", ideal: 200, content: 200 },
      { id: "email", kind: "email", ideal: 200, content: 320 },
      { id: "city", kind: "text", ideal: 120, content: 120 },
    ] as const;
    const container = SELECT + 200 + 320 + 120 - 100;
    const layout = layoutColumns(columns, container, SELECT);

    expect(layout.widths).toEqual({ name: 200, email: 220, city: 120 });
  });

  it("should_shrink_the_title_only_after_secondary_text_reaches_its_minimum", () => {
    const columns = [
      { id: "name", kind: "primary", ideal: 234, content: 300 },
      { id: "email", kind: "email", ideal: 200, content: 300 },
      { id: "orders", kind: "number", ideal: 88, content: 72 },
    ] as const;
    const emailFloor = 200;
    const container = SELECT + 250 + emailFloor + 72;
    const layout = layoutColumns(columns, container, SELECT);

    expect(layout.widths).toEqual({ name: 250, email: emailFloor, orders: 72 });
  });

  it("should_keep_every_column_at_its_content_and_scroll_when_even_the_minimums_overflow", () => {
    const columns = [
      { id: "name", kind: "primary", ideal: 300, content: 300 },
      { id: "total", kind: "money", ideal: 120, content: 110 },
    ] as const;
    const layout = layoutColumns(columns, 200, SELECT);

    expect(layout).toEqual({ widths: { name: 300, total: 110 }, spare: 0, floor: 310 });
  });

  it("should_never_shrink_chips_below_their_first_whole_chip", () => {
    const columns = [
      { id: "title", kind: "primary", ideal: 260, content: 300 },
      { id: "labels", kind: "chips", ideal: 200, content: 260, least: 180 },
    ] as const;
    const layout = layoutColumns(columns, SELECT + 160 + 180, SELECT);

    expect(layout.widths.labels).toBe(180);
  });

  it("should_keep_a_list_of_phones_whole_and_cut_text_columns_instead", () => {
    const layout = layoutColumns(
      [
        { id: "name", kind: "primary", ideal: 200, content: 200 },
        { id: "email", kind: "email", ideal: 200, content: 240 },
        { id: "phones", kind: "list", ideal: 236, content: 236, whole: true },
      ],
      SELECT + 640,
      SELECT,
    );

    expect(layout.widths.phones).toBe(236);
    expect(filled(layout)).toBe(SELECT + 640);
  });

  it("should_keep_a_resized_column_fixed_and_still_fill_the_width", () => {
    const layout = layoutColumns(
      [
        { id: "name", kind: "primary", ideal: 200, content: 200 },
        { id: "total", kind: "money", ideal: 100, content: 100 },
      ],
      800,
      SELECT,
      { name: 180 },
    );

    expect(layout.widths.name).toBe(180);
    expect(filled(layout)).toBe(800);
  });

  it("should_report_the_sum_of_minimums_as_the_floor", () => {
    const layout = layoutColumns(
      [
        { id: "name", kind: "primary", ideal: 200, content: 400 },
        { id: "email", kind: "email", ideal: 200, content: 90 },
        { id: "total", kind: "money", ideal: 100, content: 100 },
      ],
      1200,
      SELECT,
    );

    expect(layout.floor).toBe(SELECT + 320 + 90 + 100);
  });

  it("should_size_fixed_columns_to_their_widest_value_so_dates_and_phones_never_truncate", () => {
    const contents = [100, 104, 108, 112, 116, 120, 124, 128, 132, 170];

    expect(idealWidth("datetime", 60, contents)).toBe(170 + CELL_PADDING);
    expect(idealWidth("phone", 60, contents)).toBe(170 + CELL_PADDING);
    expect(idealWidth("text", 60, contents)).toBe(132 + CELL_PADDING);
  });

  it("should_keep_dates_and_phones_at_the_spec_minimum_when_values_are_short", () => {
    expect(idealWidth("datetime", 40, [40])).toBe(132);
    expect(idealWidth("phone", 40, [40])).toBe(136);
  });

  it("should_add_the_measuring_margin_to_values_but_not_to_an_exactly_measured_header", () => {
    expect(contentWidth(100, [50])).toBe(100 + CELL_PADDING);
    expect(contentWidth(40, [100])).toBe(100 + CELL_PADDING + 12);
  });

  it("should_clamp_an_identifier_ideal_to_64_through_112", () => {
    expect(idealWidth("id", 10, [10])).toBe(64);
    expect(idealWidth("id", 40, [400])).toBe(112);
  });

  it("should_keep_the_last_column_wide_enough_for_the_row_actions_shown_over_it", () => {
    const actions = 96;
    const layout = layoutColumns(
      [
        { id: "name", kind: "primary", ideal: 200, content: 200 },
        { id: "total", kind: "money", ideal: 88, content: 72 },
      ],
      SELECT + 600,
      SELECT,
      {},
      actions,
    );

    expect(layout.widths.total ?? 0).toBeGreaterThanOrEqual(actions);
    expect(filled(layout)).toBe(SELECT + 600);
  });

  it("should_keep_relations_whole_in_an_embedded_table_and_drop_chips_before_cutting_the_title", () => {
    const columns = [
      { id: "title", kind: "primary", ideal: 260, content: 300 },
      { id: "assignee", kind: "relation", ideal: 140, content: 150 },
      { id: "labels", kind: "chips", ideal: 160, content: 200, least: 140, tier: 3 },
    ] as const;
    const width = 500;
    const kept = fitColumns(columns, width, 0);
    const layout = layoutColumns(kept, width, 0);

    expect(kept.map((column) => column.id)).toEqual(["title", "assignee"]);
    expect(layout.widths.title ?? 0).toBeGreaterThanOrEqual(300);
    expect(layout.widths.assignee ?? 0).toBeGreaterThanOrEqual(150);
  });

  it("should_drop_an_embedded_column_whose_chips_do_not_fit_whole", () => {
    const columns = [
      { id: "title", kind: "primary", ideal: 260, content: 300 },
      { id: "assignee", kind: "relation", ideal: 140, content: 150 },
      { id: "creator", kind: "relation", ideal: 140, content: 150, tier: 2 },
      { id: "estimate", kind: "number", ideal: 88, content: 60, tier: 3 },
    ] as const;
    const kept = fitColumns(columns, 520, 0);

    expect(kept.map((column) => column.id)).toEqual(["title", "assignee", "estimate"]);
  });

  it("should_keep_a_short_id_at_its_content_when_spare_is_spread_evenly", () => {
    const columns = [
      { id: "id", kind: "id", ideal: 72, content: 64 },
      { id: "amount", kind: "money", ideal: 96, content: 90 },
      { id: "created", kind: "datetime", ideal: 150, content: 150 },
    ] as const;
    const layout = layoutColumns(columns, SELECT + 600, SELECT);

    expect(layout.widths.id).toBe(64);
    expect(filled(layout)).toBe(SELECT + 600);
  });

  it("should_hide_metadata_dates_then_ids_before_cutting_the_title_or_email_below_their_floor", () => {
    const columns = [
      { id: "title", kind: "primary", ideal: 320, content: 300 },
      { id: "email", kind: "email", ideal: 240, content: 240 },
      { id: "status", kind: "status", ideal: 100, content: 96 },
      { id: "ref", kind: "id", ideal: 80, content: 80, tier: 1 },
      { id: "created", kind: "datetime", ideal: 170, content: 170, tier: 0 },
    ] as const;
    const container = SELECT + 300 + 200 + 96 + 80 + 40;

    const kept = crowdColumns(columns, container, SELECT);
    const layout = layoutColumns(kept, container, SELECT);

    expect(kept.map((column) => column.id)).toEqual(["title", "email", "status", "ref"]);
    expect(layout.widths.title).toBe(300);
    expect(layout.widths.email ?? 0).toBeGreaterThanOrEqual(200);
    expect(filled(layout)).toBe(container);
  });

  it("should_hide_the_latest_column_of_the_lowest_tier_first", () => {
    const columns = [
      { id: "title", kind: "primary", ideal: 200, content: 200 },
      { id: "notes", kind: "text", ideal: 150, content: 150, tier: 2 },
      { id: "city", kind: "text", ideal: 150, content: 150, tier: 2 },
    ] as const;

    const kept = crowdColumns(columns, SELECT + 200 + 110, SELECT);

    expect(kept.map((column) => column.id)).toEqual(["title", "notes"]);
  });

  it("should_keep_the_title_at_40_percent_of_the_panel_when_it_is_cut", () => {
    const columns = [
      { id: "title", kind: "primary", ideal: 320, content: 600 },
      { id: "project", kind: "relation", ideal: 200, content: 200 },
      { id: "due", kind: "date", ideal: 100, content: 100, tier: 3 },
    ] as const;
    const container = SELECT + 600;

    const kept = crowdColumns(columns, container, SELECT);
    const layout = layoutColumns(kept, container, SELECT);

    expect(layout.widths.title ?? 0).toBeGreaterThanOrEqual(240);
    expect(layout.widths.project).toBe(200);
    expect(filled(layout)).toBe(container);
  });

  it("should_scroll_at_content_width_instead_of_cutting_when_the_essential_columns_overflow", () => {
    const columns = [
      { id: "name", kind: "primary", ideal: 300, content: 300 },
      { id: "email", kind: "email", ideal: 260, content: 260 },
      { id: "total", kind: "money", ideal: 120, content: 110 },
    ] as const;
    const container = SELECT + 400;

    const kept = crowdColumns(columns, container, SELECT);
    const layout = layoutColumns(kept, container, SELECT);

    expect(layout.widths).toEqual({ name: 300, email: 260, total: 110 });
  });

  it("should_grow_a_lone_text_column_only_a_little_and_spread_the_rest_evenly_except_ids", () => {
    const columns = [
      { id: "ref", kind: "id", ideal: 72, content: 72 },
      { id: "vehicle", kind: "relation", ideal: 120, content: 100 },
      { id: "scheduled", kind: "datetime", ideal: 170, content: 170 },
      { id: "cost", kind: "money", ideal: 96, content: 96 },
    ] as const;
    const container = SELECT + 72 + 100 + 170 + 96 + 600;

    const layout = layoutColumns(columns, container, SELECT);

    expect(layout.widths.ref).toBe(72);
    expect(layout.grows).toEqual(["vehicle", "scheduled", "cost"]);
    expect(layout.widths.vehicle ?? 0).toBeLessThan(100 + 600 / 2);
    const scheduledGrowth = (layout.widths.scheduled ?? 0) - 170;
    const costGrowth = (layout.widths.cost ?? 0) - 96;
    expect(Math.abs(scheduledGrowth - costGrowth)).toBeLessThanOrEqual(1);
    expect(filled(layout)).toBe(container);
  });

  it("should_drop_low_priority_embedded_columns_until_the_title_reaches_its_floor", () => {
    const columns = [
      { id: "title", kind: "primary", ideal: 300, content: 300 },
      { id: "creator", kind: "relation", ideal: 140, content: 140, tier: 2 },
      { id: "estimate", kind: "number", ideal: 88, content: 72, tier: 3 },
      { id: "status", kind: "status", ideal: 100, content: 96 },
    ] as const;
    const width = 520;

    const kept = fitColumns(columns, width, 0);
    const layout = layoutColumns(kept, width, 0);

    expect(kept.map((column) => column.id)).toEqual(["title", "estimate", "status"]);
    expect(layout.widths.title ?? 0).toBeGreaterThanOrEqual(300);
  });

  it("should_keep_an_email_at_its_90th_percentile_and_cut_secondary_lists_first", () => {
    const columns = [
      { id: "name", kind: "primary", ideal: 245, content: 245 },
      { id: "email", kind: "email", ideal: 250, content: 290 },
      { id: "phones", kind: "list", ideal: 216, content: 216, tier: 2 },
      { id: "socials", kind: "list", ideal: 210, content: 210, tier: 2 },
      { id: "orders", kind: "number", ideal: 102, content: 102, tier: 3 },
    ] as const;
    const container = SELECT + 990;

    const kept = crowdColumns(columns, container, SELECT);
    const layout = layoutColumns(kept, container, SELECT);

    expect(kept).toHaveLength(columns.length);
    expect(layout.widths.email ?? 0).toBeGreaterThanOrEqual(250);
    expect(layout.widths.name).toBe(245);
  });

  it("should_trim_a_secondary_list_before_cutting_an_email", () => {
    const columns = [
      { id: "name", kind: "primary" as const, ideal: 200, content: 200 },
      { id: "email", kind: "email" as const, ideal: 260, content: 280 },
      { id: "socials", kind: "list" as const, ideal: 245, content: 245 },
    ];
    const container = SELECT + 200 + 280 + 245 - 60;

    const layout = layoutColumns(columns, container, SELECT);

    expect(layout.widths["email"]).toBe(280);
  });

  it("should_take_the_measuring_margin_from_every_text_column_before_cutting_a_list", () => {
    const columns = [
      { id: "name", kind: "primary" as const, ideal: 200, content: 200, snug: 188 },
      { id: "email", kind: "email" as const, ideal: 260, content: 280, snug: 268 },
      { id: "socials", kind: "list" as const, ideal: 245, content: 245, snug: 233 },
    ];
    const container = SELECT + 200 + 280 + 245 - 24;

    const layout = layoutColumns(columns, container, SELECT);

    expect(layout.widths["socials"]).toBeGreaterThanOrEqual(233);
    expect(layout.widths["email"]).toBeGreaterThanOrEqual(268);
    expect(sum(layout.widths)).toBe(container);
  });

  it("should_never_cut_a_text_column_below_its_whole_header_label", () => {
    const header = 180;
    const columns = [
      { id: "name", kind: "primary", ideal: 200, content: 260 },
      { id: "chosen", kind: "text", ideal: 104, content: 300, header },
      { id: "sales", kind: "number", ideal: 88, content: 72 },
    ] as const;
    const container = SELECT + 260 + 300 + 72 - 200;

    const layout = layoutColumns(columns, container, SELECT);

    expect(layout.widths.chosen ?? 0).toBeGreaterThanOrEqual(header);
  });

  it("should_hide_a_low_tier_column_instead_of_squeezing_headers_when_room_runs_out", () => {
    const columns = [
      { id: "name", kind: "primary", ideal: 200, content: 200 },
      { id: "scheduled", kind: "text", ideal: 104, content: 150, header: 150 },
      { id: "notice", kind: "text", ideal: 104, content: 150, header: 150, tier: 1 },
    ] as const;
    const container = SELECT + 200 + 150 + 100;

    const kept = crowdColumns(columns, container, SELECT);

    expect(kept.map((column) => column.id)).toEqual(["name", "scheduled"]);
  });

  it("should_cut_a_long_code_column_to_its_ideal_so_a_trailing_links_column_fits_the_panel", () => {
    const codeIdeal = 180;
    const columns = [
      { id: "product", kind: "primary", ideal: 320, content: 338 },
      { id: "status", kind: "status", ideal: 150, content: 150 },
      { id: "model", kind: "code", ideal: codeIdeal, content: 310 },
      { id: "asked", kind: "date", ideal: 106, content: 106 },
      { id: "open", kind: "text", ideal: 110, content: 110, whole: true },
    ] as const;
    const container = SELECT + 338 + 150 + 310 + 106 + 110 - 100;

    const kept = crowdColumns(columns, container, SELECT);
    const layout = layoutColumns(kept, container, SELECT);

    expect(kept.map((column) => column.id)).toEqual(columns.map((column) => column.id));
    expect(layout.widths.open).toBe(110);
    expect(layout.widths.model ?? 0).toBeGreaterThanOrEqual(codeIdeal);
    expect(layout.widths.model ?? 0).toBeLessThan(310);
    expect(filled(layout)).toBe(container);
  });

  it("should_give_a_long_code_column_its_whole_value_when_the_panel_has_room", () => {
    const codeContent = 310;
    const columns = [
      { id: "product", kind: "primary", ideal: 320, content: 338 },
      { id: "model", kind: "code", ideal: 180, content: codeContent },
      { id: "asked", kind: "date", ideal: 106, content: 106 },
    ] as const;

    const layout = layoutColumns(columns, SELECT + 338 + codeContent + 106 + 200, SELECT);

    expect(layout.widths.model ?? 0).toBeGreaterThanOrEqual(codeContent);
  });

  it("should_keep_a_short_code_column_whole_when_the_table_overflows", () => {
    const columns = [
      { id: "name", kind: "primary", ideal: 300, content: 300 },
      { id: "sku", kind: "code", ideal: 96, content: 90 },
    ] as const;

    const layout = layoutColumns(columns, SELECT + 300 + 90 - 40, SELECT);

    expect(layout.widths.sku).toBe(90);
  });

  it("should_let_an_ideal_grow_past_the_kind_maximum_to_fit_the_header", () => {
    const header = 190;

    expect(idealWidth("number", header, [40])).toBe(header + CELL_PADDING);
  });
});
