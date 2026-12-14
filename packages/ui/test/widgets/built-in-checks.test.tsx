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
