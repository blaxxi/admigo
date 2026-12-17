import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { createTestAdmin, customer, lumenSpecWith, order, product } from "../factories";
import { lumen } from "../msw/lumen";
import { teamflowAdmin } from "../msw/teamflow";
import { emptyLists, renderShell } from "../shell";
import { settled } from "../settled";
import { lintRendered } from "../visual-lint";
import type { PageKind } from "../../visual-lint/shared.ts";
import "../../src/app/styles/styles.css";

const LONG_CATEGORY = { id: 1, name: "Pendant lights and ceiling fixtures for hallways" };
const STALE_AFTER_MS = 600_000;
const PIXEL =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='448' height='448'><rect width='448' height='448' fill='%23888'/></svg>";

afterEach(() => cleanup());

async function findings(kind: PageKind, rule: string, ready: string): Promise<string[]> {
  await expect.poll(() => document.querySelector(ready)).not.toBeNull();
  await settled();
  const found = await lintRendered(kind, [rule]);
  return found.map((violation) => `${violation.message} at ${violation.selector}`);
}

function orderHandlers(onRecord: () => void = () => undefined) {
  return [
    lumen.list("orders", [order(1), order(2)]),
    lumen.list("customers", [customer(1)]),
    lumen.record("orders", () => {
      onRecord();
      return order(1);
    }),
    lumen.record("customers", () => customer(1)),
  ];
}

function switchAdmin() {
  const flags = { enabled: { type: "boolean" }, retrieval_allowed: { type: "boolean" } };
  return createTestAdmin(
    [lumen.list("customers", [customer(1)]), ...emptyLists()],
    {},
    {},
    lumenSpecWith({ CustomerResource: flags, StoreCustomerRequest: flags }),
  );
}

function layout(): string[] {
  return [...document.querySelectorAll("main *")].map((element) => {
    const box = element.getBoundingClientRect();
    return [box.x, box.y, box.width, box.height].map(Math.round).join(",");
  });
}

function pictureAdmin() {
  const lamp = product(1, {
    description: { en: "A warm pool of light." },
    image_url: PIXEL,
    images: [{ id: 11, url: PIXEL, width: 8, height: 8, position: 0 }],
  });
  return createTestAdmin(
    [
      lumen.record("products", () => lamp),
      lumen.list("products", [lamp]),
      lumen.record("categories", () => ({ ...LONG_CATEGORY, parent_id: null })),
      lumen.list("categories", [{ ...LONG_CATEGORY, parent_id: null }]),
      ...emptyLists(),
    ],
    {
      resources: {
        products: {
          fields: { image_url: { type: "image", readOnly: true } },
          hiddenFields: ["images"],
        },
      },
    },
  );
}

describe("built-in components under the visual checks", () => {
  it("should_draw_no_double_hairline_when_a_record_header_shows_facts", async () => {
    await renderShell("/orders/1", { handlers: orderHandlers() });

    const found = await findings("record", "border.double", '[data-slot="facts"] dt');

    expect(found).toEqual([]);
  });

  it("should_hide_no_fact_divider_behind_a_clip_when_a_record_header_shows_facts", async () => {
    await renderShell("/orders/1", { handlers: orderHandlers() });

    const found = await findings("record", "clip.border", '[data-slot="facts"] dt');

    expect(found).toEqual([]);
  });

  it("should_center_a_switch_on_its_label_when_a_form_has_boolean_fields", async () => {
    await renderShell("/customers/new", { admin: switchAdmin() });

    const found = await findings("record", "align.optical-center", '[data-slot="switch"]');

    expect(found).toEqual([]);
  });

  it("should_line_a_phone_number_up_with_its_country_when_a_form_has_a_phone_field", async () => {
    await renderShell("/customers/new");

    const found = await findings("record", "form.row-align", 'input[type="tel"]');

    expect(found).toEqual([]);
  });

  it("should_start_the_sections_with_the_picture_when_a_record_shows_one_beside_its_title", async () => {
    await renderShell("/products/1", { admin: pictureAdmin() });

    const found = await findings("record", "inset.align", '[data-slot="record-hero"]');

    expect(found).toEqual([]);
  });

  it("should_keep_the_header_rows_together_when_a_record_shows_a_latest_child_number", async () => {
    const lamp = product(1, { created_at: "2026-11-11T03:15:00Z" });
    await renderShell("/categories/2", {
      handlers: [
        lumen.record("categories", () => ({ id: 2, name: "Desk lamps", parent_id: 1 })),
        lumen.list("categories", [{ id: 2, name: "Desk lamps", parent_id: 1 }]),
        lumen.list("products", [lamp]),
      ],
    });

    const found = await findings("record", "void.band", '[data-slot="key-number"]');

    expect(found).toEqual([]);
  });

  it("should_line_a_wide_relation_chip_up_with_its_header_when_the_title_is_long", async () => {
    await renderShell("/products", {
      handlers: [
        lumen.list("products", [product(1), product(2)]),
        lumen.list("categories", [{ ...LONG_CATEGORY, parent_id: null }]),
        lumen.record("categories", () => ({ ...LONG_CATEGORY, parent_id: null })),
      ],
    });

    const found = await findings("list", "table.cell-edge", 'td [data-slot="chip"]');

    expect(found).toEqual([]);
  });

  it("should_show_no_icon_in_an_unsorted_header_when_a_list_opens", async () => {
    await renderShell("/orders", { handlers: orderHandlers() });

    const found = await findings("list", "table.header-icon", "tbody tr");

    expect(found).toEqual([]);
  });

  it("should_set_no_text_under_12px_when_a_list_shows_counts_and_tiles", async () => {
    await renderShell("/orders", { handlers: orderHandlers() });

    const found = await findings("list", "scale.small-text", "tbody tr");

    expect(found).toEqual([]);
  });

  it("should_keep_the_card_scale_when_a_feed_has_no_records", async () => {
    await renderShell("/comments", { admin: teamflowAdmin({}), views: {} });

    const found = await findings("list", "scale.card-padding", '[data-slot="empty-state"]');

    expect(found).toEqual([]);
  });

  it("should_not_move_the_record_page_when_it_refetches_in_the_background", async () => {
    const hits = { count: 0 };
    await renderShell("/orders/1", { handlers: orderHandlers(() => (hits.count += 1)) });
    await expect.poll(() => document.querySelector('[data-slot="facts"] dt')).not.toBeNull();
    await settled();
    const before = layout();
    const seen = hits.count;
    const now = Date.now.bind(Date);

    Date.now = () => now() + STALE_AFTER_MS;
    try {
      window.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("focus"));
      await expect.poll(() => hits.count).toBeGreaterThan(seen);
      await settled();
    } finally {
      Date.now = now;
    }

    expect(layout()).toEqual(before);
  });
});
