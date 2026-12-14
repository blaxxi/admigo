import { describe, expect, it } from "vitest";
import { createTestAdmin, order } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

describe("derived helper fields on the record page", () => {
  it("should_keep_a_derived_field_shown_in_facts_or_the_header_out_of_details", async () => {
    const admin = createTestAdmin(
      [lumen.record("orders", () => order(22)), lumen.list("orders", [])],
      {
        resources: {
          orders: {
            fields: {
              card_line: {
                type: "string",
                label: "Card line",
                readOnly: true,
                derive: { template: "{payment.brand} {payment.last4}" },
              },
              status_line: {
                type: "string",
                label: "Status line",
                readOnly: true,
                derive: { template: "Now {status}" },
              },
            },
          },
        },
      },
    );

    const { screen } = await renderShell("/orders/22", {
      admin,
      records: { orders: { facts: ["card_line", "total"], header: ["status_line"] } },
    });

    await expect.element(screen.getByText("visa 4242")).toBeVisible();
    const details = document.querySelector('[data-slot="details"]')?.textContent ?? "";
    expect(details).not.toContain("Card line");
    expect(details).not.toContain("Status line");
  });
});
