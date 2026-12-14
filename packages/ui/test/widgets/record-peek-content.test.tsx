import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import type { ReactElement } from "react";
import { useShortcut } from "../../src";
import type { RecordPeekContentProps } from "../../src";
import { http, HttpResponse } from "msw";
import { createTestAdmin, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ROWS = [order(1, { number: "LM-0001" }), order(2, { number: "LM-0002" })];
const WIDE = { width: 1440, height: 900 };

function OrderPicture({ record, position, total, next }: RecordPeekContentProps): ReactElement {
  useShortcut("ArrowRight", () => next?.());
  return (
    <section aria-label="Order picture">
      <h2>{String(record.number)}</h2>
      <p data-testid="count">
        {position} of {total}
      </p>
      <button type="button" onClick={() => next?.()} disabled={next === undefined}>
        Next order
      </button>
    </section>
  );
}

function ordersAdmin() {
  return createTestAdmin([
    lumen.list("orders", ROWS),
    http.get(`${LUMEN_BASE_URL}/orders/:id`, ({ params }) =>
      HttpResponse.json({ data: ROWS.find((row) => String(row.id) === params.id) ?? {} }),
    ),
    lumen.list("customers", []),
  ]);
}

describe("record peek content", () => {
  it("should_render_the_configured_content_with_the_record_and_its_place_in_the_list", async () => {
    const { screen } = await renderShell("/orders?peek=1", {
      admin: ordersAdmin(),
      views: {},
      viewport: WIDE,
      records: { orders: { peek: OrderPicture } },
    });

    const content = screen.getByRole("region", { name: "Order picture" });
    await expect.element(content.getByRole("heading", { name: "LM-0001" })).toBeVisible();
    await expect.element(content.getByTestId("count")).toHaveTextContent("1 of 2");
  });

  it("should_move_to_the_next_record_from_the_content", async () => {
    const { screen, router } = await renderShell("/orders?peek=1", {
      admin: ordersAdmin(),
      views: {},
      viewport: WIDE,
      records: { orders: { peek: OrderPicture } },
    });
    const content = screen.getByRole("region", { name: "Order picture" });
    await expect.element(content.getByTestId("count")).toHaveTextContent("1 of 2");

    await userEvent.click(content.getByRole("button", { name: "Next order" }));

    await expect.element(content.getByRole("heading", { name: "LM-0002" })).toBeVisible();
    await expect.poll(() => router.state.location.searchStr).toContain("peek=2");
  });
});
