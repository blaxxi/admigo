import type { ConfigOverrides } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { ACCOUNT_ID, accountHandlers, accountsAdmin, accountsState } from "../fixtures/accounts";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const INVITE = "Invite account";
const OVERRIDES: ConfigOverrides = {
  resources: {
    accounts: {
      fields: {
        plans: {
          itemOperations: {
            update: "setAccountPlan",
            delete: "removeAccountPlan",
            key: "plan",
            confirmDelete: false,
          },
        },
      },
    },
  },
};

async function open(path: string) {
  const state = accountsState({ plans: [{ plan: "basic", limit: 5 }] });
  const shell = await renderShell(path, {
    admin: accountsAdmin(accountHandlers(state), OVERRIDES),
    records: { accounts: { actionBar: { actions: [INVITE] } } },
  });
  await expect.poll(() => document.querySelector("h1")?.textContent).toBe("Acme");
  return { ...shell, state };
}

function params(search: string) {
  const found = new URLSearchParams(search);
  return [found.get("action"), found.get("item")];
}

describe("actions opened from a link", () => {
  it("should_ask_before_running_an_action_that_needs_no_input", async () => {
    const { state } = await open(`/accounts/${ACCOUNT_ID}?action=inviteAccount`);

    const confirm = page.getByRole("alertdialog");
    await expect.element(confirm).toBeVisible();
    expect(state.invites).toEqual([]);
    await confirm.getByRole("button", { name: INVITE }).click();

    await expect.poll(() => state.invites).toEqual([ACCOUNT_ID]);
  });

  it("should_ask_before_an_item_delete_that_skips_its_confirmation", async () => {
    const { state, router } = await open(
      `/accounts/${ACCOUNT_ID}?action=removeAccountPlan&item=basic`,
    );

    const confirm = page.getByRole("alertdialog");
    await expect.element(confirm).toBeVisible();
    expect(state.plans).toEqual([]);
    expect(params(router.state.location.searchStr)).toEqual([null, null]);
    await confirm.getByRole("button", { name: "Delete" }).click();

    await expect.poll(() => state.plans).toEqual([{ plan: "basic", removed: true }]);
  });

  it("should_ignore_and_drop_an_item_the_record_lacks", async () => {
    const { router } = await open(`/accounts/${ACCOUNT_ID}?action=setAccountPlan&item=ghost`);

    await expect.poll(() => params(router.state.location.searchStr)).toEqual([null, null]);
    expect(page.getByRole("dialog").query()).toBeNull();
    expect(page.getByRole("alertdialog").query()).toBeNull();
  });

  it("should_run_a_clicked_action_without_an_extra_confirmation", async () => {
    const { screen, state } = await open(`/accounts/${ACCOUNT_ID}`);

    await screen.getByRole("button", { name: INVITE }).click();

    await expect.poll(() => state.invites).toEqual([ACCOUNT_ID]);
    expect(page.getByRole("alertdialog").query()).toBeNull();
  });
});

describe("an item editor kept in the url", () => {
  it("should_only_reopen_the_editor_on_reload_and_send_after_save", async () => {
    const first = await open(`/accounts/${ACCOUNT_ID}`);
    await first.screen.getByRole("button", { name: "Edit", exact: true }).click();
    await expect.element(page.getByRole("dialog").getByLabelText(/^Limit/)).toBeVisible();
    await expect
      .poll(() => params(first.router.state.location.searchStr))
      .toEqual(["setAccountPlan", "basic"]);
    const href = first.router.state.location.href;
    await first.screen.unmount();

    const { state } = await open(href);

    const dialog = page.getByRole("dialog");
    await expect.element(dialog.getByLabelText(/^Limit/)).toHaveValue("5");
    expect(state.plans).toEqual([]);
    await dialog.getByLabelText(/^Limit/).fill("7");
    await dialog.getByRole("button", { name: "Edit" }).click();
    await expect.poll(() => state.plans).toEqual([{ plan: "basic", body: { limit: 7 } }]);
  });

  it("should_keep_a_clicked_item_delete_out_of_the_url", async () => {
    const { screen, router, state } = await open(`/accounts/${ACCOUNT_ID}`);

    await screen.getByRole("button", { name: "Delete", exact: true }).click();

    await expect.poll(() => state.plans).toEqual([{ plan: "basic", removed: true }]);
    expect(params(router.state.location.searchStr)).toEqual([null, null]);
  });
});
