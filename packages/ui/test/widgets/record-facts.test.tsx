import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { useAdmin } from "../../src/shared/api";
import { recordLayout } from "../../src/widgets/record-view/model/layout";
import { Facts } from "../../src/widgets/record-view/ui/record-header";
import { createTestAdmin, order } from "../factories";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";
import { settled } from "../settled";

const NARROW_PX = 260;
const RECORD = order(22, { status: "paid", placed_on: "2026-11-10", total: 553.58 });

function OrderFacts(): ReactElement | null {
  const def = useAdmin().resources.find((resource) => resource.def.name === "orders")?.def;
  if (def === undefined) return null;
  return (
    <div style={{ width: NARROW_PX }}>
      <Facts def={def} layout={recordLayout(def, {})} record={RECORD} />
    </div>
  );
}

describe("record facts", () => {
  it("should_start_every_wrapped_row_flush_without_a_leading_divider", async () => {
    await page.viewport(1440, 900);
    await renderWithProviders(<OrderFacts />, { admin: createTestAdmin() });
    await expect
      .poll(() => document.querySelectorAll('[data-slot="facts"] dt').length)
      .toBeGreaterThan(2);

    await settled();
    const facts = document.querySelector<HTMLElement>('[data-slot="facts"]');
    const items = [...(facts?.children ?? [])].map((item) => item.getBoundingClientRect());
    const firsts = items.filter(
      (item, index) => index === 0 || item.top > (items[index - 1]?.top ?? 0) + 1,
    );
    expect(firsts.length).toBeGreaterThan(1);
    const terms = [...(facts?.querySelectorAll("dt") ?? [])].map((term) =>
      term.getBoundingClientRect(),
    );
    const left = terms[0]?.left ?? 0;
    for (const term of terms.filter(
      (term, index) => index === 0 || term.top > (terms[index - 1]?.top ?? 0) + 1,
    ))
      expect(Math.round(term.left)).toBe(Math.round(left));
    const host = facts?.parentElement?.getBoundingClientRect();
    expect(Math.round(left)).toBe(Math.round(host?.left ?? 0));
  });
});
