import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { Cell } from "../../../src/entities/resource";
import { createTestAdmin, customer, order } from "../../factories";
import { lumen } from "../../msw/lumen";
import { renderWithProviders } from "../../render";

const BUYER: FieldDef = {
  name: "buyer_id",
  type: "integer",
  label: "Buyer",
  nullable: true,
  readOnly: false,
  required: false,
  options: { kind: "resource", resource: "customers", labelField: "name" },
};

async function shown(value: number): Promise<string> {
  const admin = createTestAdmin([lumen.list("customers", [customer(1), customer(2)])]);
  const def = admin.resource("orders").def;
  const screen = await renderWithProviders(
    <span data-testid="cell">
      <Cell def={def} field={BUYER} record={{ ...order(1), buyer_id: value }} />
    </span>,
    { admin },
  );
  const cell = screen.getByTestId("cell");
  await expect.element(cell).not.toHaveTextContent(String(value), { normalizeWhitespace: true });
  return cell.element().textContent;
}

describe("option cells", () => {
  it("should_show_the_option_label_when_the_field_takes_options_from_a_resource", async () => {
    expect(await shown(2)).toBe("Customer 2");
  });

  it("should_mark_a_stale_value_by_id_when_no_option_matches", async () => {
    const admin = createTestAdmin([lumen.list("customers", [customer(1)])]);
    const def = admin.resource("orders").def;
    const screen = await renderWithProviders(
      <span data-testid="cell">
        <Cell def={def} field={BUYER} record={{ ...order(1), buyer_id: 9 }} />
      </span>,
      { admin },
    );

    await expect.element(screen.getByTestId("cell")).toHaveTextContent("#9");
  });
});
