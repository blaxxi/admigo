import { describe, expect, it } from "vitest";
import { ACCOUNT_ID, accountHandlers, accountsAdmin, accountsState } from "../fixtures/accounts";
import { renderShell } from "../shell";
import type { RecordSettings } from "../../src/shared/config";
import "../../src/app/styles/styles.css";

const FAILED = "The invite wasn't sent";
const SEND_AGAIN = "Send again";
const NOTICES = {
  accounts: {
    notices: [
      {
        from: "created" as const,
        when: { field: "inviteSent", op: "eq" as const, value: false },
        title: FAILED,
        action: "inviteAccount",
        actionLabel: SEND_AGAIN,
      },
    ],
  },
};

async function create(
  inviteSent: boolean,
  records: Readonly<Record<string, RecordSettings>> = NOTICES,
) {
  const state = accountsState();
  state.created = { inviteSent };
  const shell = await renderShell("/accounts/new", {
    admin: accountsAdmin(accountHandlers(state)),
    records,
  });
  await shell.screen.getByLabelText(/^Company/).fill("Acme");
  await shell.screen.getByLabelText(/^Email/).fill("ops@acme.test");
  await shell.screen.getByRole("button", { name: /^Create/ }).click();
  await expect.poll(() => shell.router.state.location.pathname).toBe(`/accounts/${ACCOUNT_ID}`);
  return { ...shell, state };
}

describe("create result notice", () => {
  it("should_show_the_notice_once_and_run_its_action", async () => {
    const { screen, router, state } = await create(false);

    await expect.element(screen.getByText(FAILED)).toBeVisible();
    await expect
      .poll(() => JSON.stringify(router.state.location.state))
      .not.toContain("inviteSent");
    await screen.getByRole("button", { name: SEND_AGAIN }).click();
    await expect.poll(() => state.invites).toEqual([ACCOUNT_ID]);
  });

  it("should_show_the_notice_on_a_profile_page", async () => {
    const { screen } = await create(false, {
      accounts: { ...NOTICES.accounts, shape: "profile" as const },
    });

    await expect.element(screen.getByText(FAILED)).toBeVisible();
  });

  it("should_stay_quiet_when_the_side_effect_worked", async () => {
    const { screen } = await create(true);

    await expect.element(screen.getByRole("heading", { name: "Acme" })).toBeVisible();
    expect(screen.getByText(FAILED).query()).toBeNull();
  });

  it("should_not_show_the_notice_on_a_plain_visit", async () => {
    const { screen } = await renderShell(`/accounts/${ACCOUNT_ID}`, {
      admin: accountsAdmin(accountHandlers(accountsState({ inviteSent: false }))),
      records: NOTICES,
    });

    await expect.element(screen.getByRole("heading", { name: "Acme" })).toBeVisible();
    expect(screen.getByText(FAILED).query()).toBeNull();
  });
});
