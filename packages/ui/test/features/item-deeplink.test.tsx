import type { ConfigOverrides } from "@admigo/core";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { ACCOUNT_ID, accountHandlers, accountsAdmin, accountsState } from "../fixtures/accounts";
import { renderShell } from "../shell";
import { clearToasts } from "../toast";
import "../../src/app/styles/styles.css";

const OVERRIDES: ConfigOverrides = {
  resources: {
    accounts: {
      fields: {
        plans: {
          itemOperations: { create: "setAccountPlan", update: "setAccountPlan", key: "plan" },
        },
      },
    },
  },
  operations: {
    approveRequest: {
      successMessage: "{$answer.plan} approved for {$answer.company}",
      successLink: {
        label: "Open plan settings",
        href: "/accounts/{$answer.accountId}?action=setAccountPlan&item={$answer.plan}",
      },
    },
  },
};

function shell(path: string) {
  const state = accountsState({ plans: [{ plan: "basic", limit: 5 }] });
  return renderShell(path, { admin: accountsAdmin(accountHandlers(state), OVERRIDES) }).then(
    (opened) => ({ ...opened, state }),
  );
}

afterEach(() => clearToasts());

describe("item action in the url", () => {
  it("should_keep_the_params_while_the_item_editor_is_open", async () => {
    const { router, state } = await shell(
      `/accounts/${ACCOUNT_ID}?action=setAccountPlan&item=basic`,
    );

    const dialog = page.getByRole("dialog");
    await expect.element(dialog.getByLabelText(/^Limit/)).toHaveValue("5");
    expect(new URLSearchParams(router.state.location.searchStr).get("item")).toBe("basic");
    await dialog.getByLabelText(/^Limit/).fill("8");
    await dialog.getByRole("button", { name: "Edit" }).click();

    await expect.poll(() => state.plans).toEqual([{ plan: "basic", body: { limit: 8 } }]);
    await expect
      .poll(() => new URLSearchParams(router.state.location.searchStr).get("item"))
      .toBeNull();
  });

  it("should_open_the_create_for_an_item_the_record_lacks_yet", async () => {
    const { state } = await shell(`/accounts/${ACCOUNT_ID}?action=setAccountPlan&item=pro`);

    const dialog = page.getByRole("dialog");
    await dialog.getByLabelText(/^Limit/).fill("3");
    await dialog.getByRole("button", { name: "Add plan" }).click();

    await expect.poll(() => state.plans).toEqual([{ plan: "pro", body: { limit: 3 } }]);
  });
});

describe("toast action to a record action", () => {
  it("should_open_the_item_editor_on_the_record_from_the_toast", async () => {
    const { screen, router } = await shell("/requests");

    await screen.getByRole("button", { name: /^Actions for/ }).click();
    await page.getByRole("menuitem", { name: "Approve request" }).click();
    await page.getByRole("button", { name: "Open plan settings" }).click();

    await expect.poll(() => router.state.location.pathname).toBe(`/accounts/${ACCOUNT_ID}`);
    await expect.element(page.getByRole("dialog").getByLabelText(/^Limit/)).toBeVisible();
  });
});
