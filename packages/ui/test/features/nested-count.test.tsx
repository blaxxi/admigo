import type { ConfigOverrides } from "@admigo/core";
import { userEvent } from "vitest/browser";
import { describe, expect, it } from "vitest";
import { act } from "../act";
import { ACCOUNT_ID, accountHandlers, accountsAdmin, accountsState } from "../fixtures/accounts";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const LIMIT = 5;
const ISSUE = "Issue token";
const REASON = `This account already has ${String(LIMIT)} active tokens`;
const REVOKED = "2026-11-01T09:00:00Z";

const OVERRIDES: ConfigOverrides = {
  resources: {
    accounts: {
      fields: {
        liveTokens: {
          type: "integer",
          derive: { count: "tokens", where: { field: "revokedAt", op: "empty" } },
        },
        tokens: { surfaces: { record: { summary: `{liveTokens} of ${String(LIMIT)} active` } } },
      },
    },
  },
  operations: {
    issueAccountToken: {
      label: ISSUE,
      placement: ["detail"],
      disabledWhen: { field: "liveTokens", op: "gte", value: LIMIT },
      disabledReason: REASON,
    },
  },
};

function tokens(active: number) {
  return [
    ...Array.from({ length: active }, (_, index) => ({
      id: `k${String(index)}`,
      name: `Token ${String(index)}`,
      revokedAt: null,
    })),
    { id: "old", name: "Old token", revokedAt: REVOKED },
  ];
}

async function open(active: number) {
  const state = accountsState({ tokens: tokens(active) });
  return renderShell(`/accounts/${ACCOUNT_ID}`, {
    admin: accountsAdmin(accountHandlers(state), OVERRIDES),
    records: { accounts: { actionBar: { actions: [ISSUE] } } },
  });
}

describe("limit from a nested count", () => {
  it("should_disable_the_action_with_its_reason_at_the_limit", async () => {
    const { screen } = await open(LIMIT);

    const issue = screen.getByRole("button", { name: ISSUE });
    await expect.element(issue).toBeDisabled();
    const trigger = issue.element().closest<HTMLElement>('[data-slot="denied"]');
    if (trigger === null) throw new Error("The disabled button has no reason.");
    await act(() => userEvent.hover(trigger));

    await expect.element(screen.getByText(REASON)).toBeVisible();
  });

  it("should_count_only_active_rows_in_the_section_summary", async () => {
    const { screen } = await open(LIMIT - 1);

    await expect
      .element(screen.getByText(`${String(LIMIT - 1)} of ${String(LIMIT)} active`))
      .toBeVisible();
    await expect.element(screen.getByRole("button", { name: ISSUE })).toBeEnabled();
  });
});
