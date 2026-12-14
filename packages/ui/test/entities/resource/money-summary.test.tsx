import type { FieldDef } from "@admigo/core";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { Cell, CellSurfaceScope, DetailValue } from "../../../src/entities/resource";
import { createTestAdmin, order } from "../../factories";
import { renderWithProviders } from "../../render";

const COST = 0.004549517;
const COST_FIELD: FieldDef = {
  name: "cost",
  label: "Cost",
  type: "money",
  money: { scale: "decimal", currency: "USD" },
  nullable: true,
  readOnly: true,
  required: false,
};

async function shown(wrap: (cell: ReactElement) => ReactElement): Promise<Element> {
  const admin = createTestAdmin();
  const def = admin.resource("orders").def;
  const screen = await renderWithProviders(
    <span data-testid="cell">
      {wrap(<Cell def={def} field={COST_FIELD} record={{ ...order(1), cost: COST }} />)}
    </span>,
    { admin },
  );
  await expect.element(screen.getByTestId("cell")).toBeInTheDocument();
  return screen.getByTestId("cell").element();
}

describe("money in a record summary", () => {
  it("should_round_a_tiny_amount_to_two_significant_digits_with_the_exact_amount_in_its_title", async () => {
    const cell = await shown((own) => <CellSurfaceScope value="record">{own}</CellSurfaceScope>);

    expect(cell.textContent).toBe("$0.0045");
    expect(cell.querySelector("[title]")?.getAttribute("title")).toBe("$0.004549517");
  });

  it("should_keep_every_digit_in_the_record_details", async () => {
    const cell = await shown((own) => (
      <CellSurfaceScope value="record">
        <DetailValue value>{own}</DetailValue>
      </CellSurfaceScope>
    ));

    expect(cell.textContent).toBe("$0.004549517");
  });
});
