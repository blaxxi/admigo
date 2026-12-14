import { describe, expect, it } from "vitest";
import { accountHandlers, accountsAdmin, accountsState } from "../fixtures/accounts";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

describe("field actions", () => {
  it("should_keep_the_configured_order", async () => {
    await renderShell("/requests", {
      admin: accountsAdmin(accountHandlers(accountsState())),
      fields: { requests: { status: { actions: ["rejectRequest", "approveRequest"] } } },
    });

    await expect
      .poll(() =>
        [...document.querySelectorAll('td[data-col="status"] button')].map((button) =>
          button.textContent?.trim(),
        ),
      )
      .toEqual(["Reject request", "Approve request"]);
  });
});
