import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import type { FormSettings } from "../../src/shared/config";
import { createTestAdmin, customer } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import { gate } from "../settled";
import { clearToasts, expectToast } from "../toast";
import "../../src/app/styles/styles.css";

const CUSTOMER_ID = 4;
const CREATED_ID = 9;
const NEW_NAME = "Grace Hopper";
const NEW_EMAIL = "grace@example.test";
const server = gate();

const COPY: FormSettings = {
  create: "page",
  copy: {
    create: {
      label: "Add customer",
      title: "Add a verified customer",
      description: "Record a customer with a confirmed email.",
      submit: "Add customer",
      submitting: "Adding customer…",
      done: "Customer added",
    },
    edit: {
      title: "Rename {name}",
      description: "Change how this customer is addressed.",
      submit: "Save customer",
      submitting: "Saving customer…",
      done: "Customer saved",
    },
  },
};

function admin() {
  return createTestAdmin([
    lumen.list("customers", [customer(CUSTOMER_ID)]),
    lumen.record("customers", () => customer(CUSTOMER_ID)),
    lumen.list("orders", []),
    http.post(`${LUMEN_BASE_URL}/customers`, async () => {
      await server.passed();
      return HttpResponse.json({ data: customer(CREATED_ID, { name: NEW_NAME }) }, { status: 201 });
    }),
    lumen.update("customers", async () => {
      await server.passed();
      return customer(CUSTOMER_ID, { name: NEW_NAME });
    }),
  ]);
}

function pageTitle(): string | undefined {
  return document.querySelector('[data-slot="form-page"] h1')?.textContent ?? undefined;
}

afterEach(async () => {
  server.open();
  await clearToasts();
});

describe("form copy per resource", () => {
  it("should_label_the_create_button_with_the_configured_copy", async () => {
    const { screen } = await renderShell("/customers", {
      admin: admin(),
      forms: { customers: COPY },
    });

    await expect
      .element(screen.getByRole("link", { name: "Add customer" }))
      .toHaveAttribute("href", "/customers/new");
  });

  it("should_title_describe_submit_and_announce_the_create_page_with_the_configured_copy", async () => {
    const { screen } = await renderShell("/customers/new", {
      admin: admin(),
      forms: { customers: COPY },
    });

    await expect.poll(pageTitle).toBe("Add a verified customer");
    await expect
      .element(screen.getByText("Record a customer with a confirmed email."))
      .toBeVisible();
    await screen.getByLabelText("Name").fill(NEW_NAME);
    await screen.getByLabelText("Email").fill(NEW_EMAIL);
    await screen.getByRole("button", { name: /^Add customer/ }).click();

    await expect.element(screen.getByRole("button", { name: /Adding customer…/ })).toBeVisible();
    server.open();
    await expectToast("Customer added");
  });

  it("should_title_submit_and_announce_the_edit_page_with_the_configured_copy", async () => {
    const { screen } = await renderShell(`/customers/${String(CUSTOMER_ID)}/edit`, {
      admin: admin(),
      forms: { customers: COPY },
    });

    await expect.poll(pageTitle).toBe(`Rename Customer ${String(CUSTOMER_ID)}`);
    await expect.element(screen.getByText("Change how this customer is addressed.")).toBeVisible();
    await screen.getByLabelText("Name").fill(NEW_NAME);
    await screen.getByRole("button", { name: /^Save customer/ }).click();

    await expect.element(screen.getByRole("button", { name: /Saving customer…/ })).toBeVisible();
    server.open();
    await expectToast("Customer saved");
  });

  it("should_title_and_describe_the_create_dialog_with_the_configured_copy", async () => {
    const { screen } = await renderShell("/customers", {
      admin: admin(),
      forms: { customers: { ...COPY, create: "dialog" } },
    });

    await screen.getByRole("link", { name: "Add customer" }).click();

    const dialog = page.getByRole("dialog");
    await expect.element(dialog.getByText("Add a verified customer")).toBeVisible();
    await expect
      .element(dialog.getByText("Record a customer with a confirmed email."))
      .toBeVisible();
    await expect.element(dialog.getByRole("button", { name: /^Add customer/ })).toBeVisible();
  });

  it("should_keep_the_default_copy_without_configuration", async () => {
    const { screen } = await renderShell("/customers/new", { admin: admin() });

    await expect.poll(pageTitle).toBe("New");
    await expect.element(screen.getByRole("button", { name: /^Create/ })).toBeVisible();
  });
});
