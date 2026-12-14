import type { ConfigOverrides } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { ACCOUNT_ID, accountHandlers, accountsAdmin, accountsState } from "../fixtures/accounts";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ADJUST = "Adjust credit";
const SHORT_SCREEN = { width: 1440, height: 360 };
const EDGE = 1;

const INVITE = "Invite account";
const LONG_BODY = Array.from(
  { length: 12 },
  () => "The invite links to a page for choosing a password.",
).join(" ");

const OVERRIDES: ConfigOverrides = {
  resources: { accounts: { relations: { entries: { showEmpty: true } } } },
  operations: {
    inviteAccount: {
      label: INVITE,
      confirm: { title: "Send the invite?", body: LONG_BODY, submit: "Send invite" },
    },
    adjustAccount: {
      label: ADJUST,
      resource: "accounts-entries",
      placement: ["list"],
      confirm: {
        title: ADJUST,
        body: "Change the credit by hand. The ledger keeps your note.",
        submit: "Save",
      },
      fields: {
        deltaMicros: { label: "Amount", description: "Use + to add and - to remove." },
        note: { label: "Note", format: "multiline", description: "Visible to admins only." },
        reference: { label: "Reference", description: "An id from the payment provider." },
      },
    },
  },
};

function inView(element: Element): boolean {
  const box = element.getBoundingClientRect();
  return box.top >= -EDGE && box.bottom <= innerHeight + EDGE;
}

function shownAt(element: Element): boolean {
  const box = element.getBoundingClientRect();
  const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  return hit !== null && (hit === element || element.contains(hit));
}

async function openDialog(button: string, role: "dialog" | "alertdialog"): Promise<HTMLElement> {
  const state = accountsState();
  const { screen } = await renderShell(`/accounts/${ACCOUNT_ID}`, {
    admin: accountsAdmin(accountHandlers(state), OVERRIDES),
    viewport: SHORT_SCREEN,
  });
  await screen.getByRole("button", { name: button }).click();
  await expect.element(page.getByRole(role)).toBeVisible();
  const dialog = document.querySelector<HTMLElement>(`[role="${role}"]`);
  if (dialog === null) throw new Error("No dialog opened.");
  return dialog;
}

describe("dialogs taller than the screen", () => {
  it("should_keep_the_dialog_inside_the_viewport_and_scroll_its_body", async () => {
    const dialog = await openDialog(ADJUST, "dialog");

    await expect.poll(() => inView(dialog)).toBe(true);
    expect(dialog.scrollHeight).toBeGreaterThan(dialog.clientHeight);
  });

  it("should_keep_the_title_and_the_submit_button_on_screen_while_scrolled", async () => {
    const dialog = await openDialog(ADJUST, "dialog");
    const title = page.getByRole("dialog").getByRole("heading", { name: ADJUST }).element();
    const save = page.getByRole("dialog").getByRole("button", { name: "Save" }).element();

    for (const top of [0, dialog.scrollHeight / 2, dialog.scrollHeight]) {
      dialog.scrollTop = top;
      await expect.poll(() => inView(title) && shownAt(title)).toBe(true);
      expect(inView(save) && shownAt(save)).toBe(true);
    }
  });

  it("should_keep_a_long_confirmation_inside_the_viewport_with_its_buttons_shown", async () => {
    const dialog = await openDialog(INVITE, "alertdialog");
    const send = page.getByRole("alertdialog").getByRole("button", { name: "Send invite" });

    await expect.poll(() => inView(dialog)).toBe(true);
    expect(dialog.scrollHeight).toBeGreaterThan(dialog.clientHeight);
    expect(inView(send.element()) && shownAt(send.element())).toBe(true);
  });
});
