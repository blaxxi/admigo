import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { Cell } from "../../../src/entities/resource";
import { createTestAdmin, order } from "../../factories";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const BASE = { nullable: true, readOnly: false, required: false, type: "string" } as const;
const NARROW_PX = [120, 220, 270];
const WIDE_PX = 480;
const LONG_TITLE = "Linen throw pillow cover in oatmeal, large size";
const SHORT_TITLE = "Pillow";

async function shown(field: FieldDef, title: string, width: number) {
  const admin = createTestAdmin();
  return renderWithProviders(
    <span data-testid="value" className="block" style={{ width }}>
      <Cell
        def={admin.resource("orders").def}
        field={field}
        record={{ ...order(1), title, kind: "Home" }}
      />
    </span>,
    { admin },
  );
}

function sublineShown(): boolean {
  const subline = document.querySelector('[data-slot="cell-subline"]');
  const frame = document.querySelector('[data-testid="value"]');
  if (subline === null || frame === null) return false;
  const inner = subline.getBoundingClientRect();
  const outer = frame.getBoundingClientRect();
  return inner.width > 0 && inner.top < outer.bottom - 1 && inner.bottom > outer.top + 1;
}

describe.each(["inline", "below"] as const)("a %s secondary line", (layout) => {
  const field: FieldDef = {
    ...BASE,
    name: "title",
    label: "Title",
    secondary: "{kind}",
    secondaryLayout: layout,
  };

  it.each(NARROW_PX)(
    "should_drop_the_secondary_when_the_primary_value_is_truncated_at_%ipx",
    async (width) => {
      await shown(field, LONG_TITLE, width);

      await expect.poll(sublineShown).toBe(false);
    },
  );

  it("should_show_the_secondary_when_the_primary_value_fits", async () => {
    await shown(field, SHORT_TITLE, WIDE_PX);

    await expect.poll(sublineShown).toBe(true);
  });
});
