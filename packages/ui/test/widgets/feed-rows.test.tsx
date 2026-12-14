import { describe, expect, it } from "vitest";
import { RecordList } from "../../src";
import { createTestAdmin, customer, order } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const NARROW = { width: 1100, height: 800 } as const;
const NOTE =
  "Added the screenshots from the review session to the shared folder so everyone can compare";
const AS_TEXT = { resources: { orders: { fields: { status: { type: "text" as const } } } } };

function admin() {
  const ada = customer(2, { name: "Ada Lovelace" });
  return createTestAdmin(
    [
      lumen.list("orders", [order(1, { status: NOTE, customer: ada, customer_id: 2 })]),
      lumen.list("customers", [ada]),
    ],
    AS_TEXT,
  );
}

function Feed() {
  return (
    <div style={{ width: 420 }}>
      <RecordList resource="orders" variant="feed" label="Notes" />
    </div>
  );
}

function NarrowFeed() {
  return (
    <div style={{ width: 300 }}>
      <RecordList resource="orders" variant="feed" label="Notes" />
    </div>
  );
}

function cut(element: Element | null): boolean {
  return element instanceof HTMLElement && element.scrollWidth > element.clientWidth + 1;
}

describe("feed rows", () => {
  it("should_wrap_a_long_note_and_keep_its_record_chip_whole_when_the_row_is_narrow", async () => {
    await renderShell("/", { admin: admin(), viewport: NARROW, home: Feed });
    const row = () => document.querySelector('[data-slot="record-list-feed"] [role="listitem"]');
    await expect.poll(() => row()?.textContent ?? "").toContain("Ada Lovelace");

    const note = [...(row()?.querySelectorAll("span") ?? [])].find(
      (span) => span.textContent === NOTE,
    );
    expect(note?.getClientRects().length).toBeGreaterThan(0);
    expect((note?.getBoundingClientRect().height ?? 0) > 20).toBe(true);
    expect(cut(row()?.querySelector('[data-slot="chip"]') ?? null)).toBe(false);
  });

  it("should_give_the_record_chip_the_full_row_under_the_note_and_its_time", async () => {
    const long = customer(2, { name: "Prototype student onboarding emails" });
    const narrow = createTestAdmin(
      [
        lumen.list("orders", [order(1, { status: NOTE, customer: long, customer_id: 2 })]),
        lumen.list("customers", [long]),
      ],
      AS_TEXT,
    );
    await renderShell("/", { admin: narrow, viewport: NARROW, home: NarrowFeed });
    const row = () => document.querySelector('[data-slot="record-list-feed"] [role="listitem"]');
    await expect.poll(() => row()?.textContent ?? "").toContain("Prototype");

    const chip = row()?.querySelector('[data-slot="chip"]');
    expect([chip, ...(chip?.querySelectorAll("*") ?? [])].some((part) => cut(part ?? null))).toBe(
      false,
    );
  });
});
