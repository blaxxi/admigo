import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { createTestAdmin, customer } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const NAME = "Ada Park";
const RENAMED = "Ada Lovelace";
const TITLE = "Edit customer";
const DESCRIPTION = "Update contact details.";
const IN_A_DIALOG = {
  edit: "dialog",
  copy: { edit: { title: TITLE, description: DESCRIPTION } },
} as const;

afterEach(() => cleanup());

function customers(saved: { name?: unknown }) {
  return createTestAdmin([
    lumen.list("customers", [customer(4, { name: NAME })]),
    lumen.record("customers", () => customer(4, { name: NAME })),
    lumen.update("customers", () => {
      saved.name = RENAMED;
      return Promise.resolve(customer(4, { name: RENAMED }));
    }),
    lumen.list("orders", []),
  ]);
}

describe("edit form in a dialog", () => {
  it("should_edit_the_record_in_a_dialog_over_its_page", async () => {
    const saved: { name?: unknown } = {};
    const { router, screen } = await renderShell("/customers/4", {
      admin: customers(saved),
      forms: { customers: IN_A_DIALOG },
    });
    await expect.element(screen.getByRole("heading", { level: 1, name: NAME })).toBeVisible();

    await screen.getByRole("button", { name: "Edit", exact: true }).click();

    const dialog = page.getByRole("dialog", { name: TITLE });
    await expect.element(dialog).toBeVisible();
    await expect.element(dialog.getByText(DESCRIPTION)).toBeVisible();
    expect(router.state.location.pathname).toBe("/customers/4");
    await dialog.getByRole("textbox", { name: "Name" }).fill(RENAMED);
    await dialog.getByRole("button", { name: "Save changes" }).click();

    await expect.poll(() => saved.name).toBe(RENAMED);
    await expect.poll(() => document.querySelector('[role="dialog"]')).toBeNull();
    expect(router.state.location.pathname).toBe("/customers/4");
  });

  it("should_open_the_edit_dialog_when_a_row_is_clicked", async () => {
    const { router } = await renderShell("/customers", {
      admin: customers({}),
      forms: { customers: { ...IN_A_DIALOG, open: "edit" } },
    });
    await expect.poll(() => document.querySelector('[data-slot="row-link"]')).not.toBeNull();

    document
      .querySelector<HTMLAnchorElement>('[data-slot="row-link"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));

    await expect.element(page.getByRole("dialog", { name: TITLE })).toBeVisible();
    expect(router.state.location.searchStr).not.toContain("peek=");
    expect(router.state.location.pathname).toBe("/customers");
  });

  it("should_fill_the_edit_copy_from_the_record_when_a_row_opens_the_dialog", async () => {
    await renderShell("/customers", {
      admin: customers({}),
      forms: {
        customers: {
          edit: "dialog",
          open: "edit",
          copy: {
            edit: { title: "Edit {name}", description: "Writes to {email}", submit: "Save {name}" },
          },
        },
      },
    });
    await expect.poll(() => document.querySelector('[data-slot="row-link"]')).not.toBeNull();

    document
      .querySelector<HTMLAnchorElement>('[data-slot="row-link"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));

    const dialog = page.getByRole("dialog", { name: `Edit ${NAME}` });
    await expect.element(dialog).toBeVisible();
    await expect.element(dialog.getByText("Writes to customer4@example.test")).toBeVisible();
    await expect.element(dialog.getByRole("button", { name: `Save ${NAME}` })).toBeVisible();
  });
});
