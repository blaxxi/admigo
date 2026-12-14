import type { ConfigOverrides } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { accountHandlers, accountsAdmin, accountsState } from "../fixtures/accounts";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const EMAIL_LABEL = "Work email (invite)";
const EMAIL_HELP = "We send the invite here";
const COPY: ConfigOverrides = {
  operations: {
    createAccount: {
      fields: { email: { label: EMAIL_LABEL, description: EMAIL_HELP } },
    },
  },
};
const SERVER_ONLY: ConfigOverrides = {
  operations: { createAccount: { form: { errorSummary: "server" } } },
};

function summary(): Element | null {
  return document.querySelector('[data-slot="error-summary"]');
}

async function createPage(overrides: ConfigOverrides) {
  return renderShell("/accounts/new", {
    admin: accountsAdmin(accountHandlers(accountsState()), overrides),
  });
}

async function createDialog(overrides: ConfigOverrides) {
  const shell = await renderShell("/accounts", {
    admin: accountsAdmin(accountHandlers(accountsState()), overrides),
    forms: { accounts: { create: "dialog" } },
  });
  await expect.poll(() => document.body.textContent).toContain("Acme");
  await shell.screen.getByRole("link", { name: "New" }).click();
  await expect.element(page.getByRole("dialog")).toBeVisible();
  return shell;
}

describe("resource create form follows its create operation", () => {
  it("should_label_and_describe_a_field_as_the_create_operation_does_on_the_page", async () => {
    const { screen } = await createPage(COPY);

    await expect.element(screen.getByLabelText(EMAIL_LABEL, { exact: false })).toBeVisible();
    await expect.element(screen.getByText(EMAIL_HELP)).toBeVisible();
  });

  it("should_label_and_describe_a_field_as_the_create_operation_does_in_the_dialog", async () => {
    await createDialog(COPY);
    const dialog = page.getByRole("dialog");

    await expect.element(dialog.getByLabelText(EMAIL_LABEL, { exact: false })).toBeVisible();
    await expect.element(dialog.getByText(EMAIL_HELP)).toBeVisible();
  });

  it("should_keep_the_record_label_elsewhere_when_only_the_operation_renames_it", async () => {
    const { screen } = await renderShell("/accounts", {
      admin: accountsAdmin(accountHandlers(accountsState()), COPY),
    });

    await expect.element(screen.getByRole("columnheader", { name: /^Email/ })).toBeVisible();
    expect(screen.getByText(EMAIL_LABEL).query()).toBeNull();
  });

  it("should_show_the_fix_summary_by_default_on_the_create_page", async () => {
    const { screen } = await createPage({});

    await screen.getByRole("button", { name: /^Create/ }).click();

    await expect.poll(summary).not.toBeNull();
  });

  it("should_skip_the_fix_summary_on_the_create_page_when_the_operation_says_server", async () => {
    const { screen } = await createPage(SERVER_ONLY);

    await screen.getByRole("button", { name: /^Create/ }).click();

    await expect.poll(() => document.querySelectorAll('[aria-invalid="true"]').length).toBe(2);
    expect(summary()).toBeNull();
  });

  it("should_skip_the_fix_summary_in_the_create_dialog_when_the_operation_says_server", async () => {
    await createDialog(SERVER_ONLY);
    const dialog = page.getByRole("dialog");

    await dialog.getByRole("button", { name: /^Create/ }).click();

    await expect.poll(() => document.querySelectorAll('[aria-invalid="true"]').length).toBe(2);
    expect(summary()).toBeNull();
  });
});
