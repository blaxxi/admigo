import type { ConfigOverrides } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { ACCOUNT_ID, accountHandlers, accountsAdmin, accountsState } from "../../fixtures/accounts";
import { renderShell } from "../../shell";
import "../../../src/app/styles/styles.css";

const FREE = "Free";
const MICROS = { scale: "minor", exponent: 6, encoding: "string" } as const;

function overrides(zero?: string): ConfigOverrides {
  return {
    resources: {
      accounts: {
        fields: {
          creditMicros: {
            type: "money",
            label: "Balance",
            money: { ...MICROS, ...(zero === undefined ? {} : { zero }) },
          },
        },
      },
    },
  };
}

function balanceCell(): string | undefined {
  const table = document.querySelector("table");
  const headers = [...(table?.querySelectorAll("thead th") ?? [])].map((th) => th.textContent);
  const at = headers.findIndex((text) => text?.includes("Balance"));
  return table?.querySelectorAll('tr[data-slot="row"] td')[at]?.textContent ?? undefined;
}

describe("zero money text", () => {
  it("should_write_the_configured_zero_text_for_a_zero_amount", async () => {
    await renderShell("/accounts", {
      admin: accountsAdmin(accountHandlers(accountsState({ creditMicros: "0" })), overrides(FREE)),
    });

    await expect.poll(balanceCell).toBe(FREE);
  });

  it("should_keep_the_amount_without_zero_text_or_when_not_zero", async () => {
    await renderShell("/accounts", {
      admin: accountsAdmin(
        accountHandlers(accountsState({ creditMicros: "2000000" })),
        overrides(FREE),
      ),
    });

    await expect.poll(balanceCell).toBe("$2.00");
  });

  it("should_write_the_zero_text_on_the_record_page", async () => {
    const { screen } = await renderShell(`/accounts/${ACCOUNT_ID}`, {
      admin: accountsAdmin(accountHandlers(accountsState({ creditMicros: "0" })), overrides(FREE)),
    });

    await expect.element(screen.getByText(FREE)).toBeVisible();
  });
});
