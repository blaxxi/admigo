import type { ConfigOverrides } from "@admigo/core";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { createTestAdmin, customer } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const CUSTOMER_ID = 4;
const CREATED_ID = 9;
const EDIT_PATH = `/customers/${String(CUSTOMER_ID)}/edit`;
const NEW_NAME = "Ada Lovelace";
const NEW_EMAIL = "ada@example.test";

function admin(overrides: ConfigOverrides = {}) {
  return createTestAdmin(
    [
      lumen.record("customers", () => customer(CUSTOMER_ID)),
      lumen.list("customers", [customer(CUSTOMER_ID)]),
      lumen.list("orders", []),
      lumen.update("customers", async () =>
        Promise.resolve(customer(CUSTOMER_ID, { name: NEW_NAME })),
      ),
    ],
    overrides,
  );
}

function changes(): string {
  return document.querySelector('[data-slot="form-changes"]')?.textContent ?? "";
}

describe("save bar change summary", () => {
  it("should_name_the_changed_fields_in_the_save_bar", async () => {
    const { screen } = await renderShell(EDIT_PATH, { admin: admin() });
    const name = screen.getByLabelText("Name");
    await expect.element(name).toBeVisible();
    expect(changes()).toBe("");

    await name.fill(NEW_NAME);
    await screen.getByLabelText("Email").fill(NEW_EMAIL);

    await expect.poll(changes).toBe("Changed: Name, Email");
  });

  it("should_forget_a_field_that_is_changed_back", async () => {
    const { screen } = await renderShell(EDIT_PATH, { admin: admin() });
    const name = screen.getByLabelText("Name");
    await expect.element(name).toBeVisible();

    await name.fill(NEW_NAME);
    await expect.poll(changes).toBe("Changed: Name");
    await name.fill(`Customer ${String(CUSTOMER_ID)}`);

    await expect.poll(changes).toBe("");
  });

  it("should_describe_the_change_with_the_configured_function", async () => {
    const { screen } = await renderShell(EDIT_PATH, {
      admin: admin(),
      forms: {
        customers: {
          describeChange: (changed) =>
            changed.map((change) => `${change.label} → ${String(change.after)}`).join("; "),
        },
      },
    });
    const name = screen.getByLabelText("Name");
    await expect.element(name).toBeVisible();

    await name.fill(NEW_NAME);

    await expect.poll(changes).toBe(`Name → ${NEW_NAME}`);
  });
});

describe("after save navigation", () => {
  it("should_open_a_filtered_list_of_another_resource_after_saving", async () => {
    const { screen, router } = await renderShell(EDIT_PATH, {
      admin: admin(),
      forms: {
        customers: {
          afterSave: {
            to: "orders",
            filters: (record) => [{ field: "customer_id", op: "eq", value: record["id"] }],
          },
        },
      },
    });
    const name = screen.getByLabelText("Name");
    await expect.element(name).toBeVisible();

    await name.fill(NEW_NAME);
    await screen.getByRole("button", { name: /Save/ }).first().click();

    await expect.poll(() => router.state.location.pathname).toBe("/orders");
    expect(router.state.location.searchStr).toContain("customer_id");
    expect(router.state.location.searchStr).toContain(String(CUSTOMER_ID));
  });

  it("should_return_to_the_list_after_saving_when_asked", async () => {
    const { screen, router } = await renderShell(EDIT_PATH, {
      admin: admin(),
      forms: { customers: { afterSave: { to: "list" } } },
    });
    const name = screen.getByLabelText("Name");
    await expect.element(name).toBeVisible();

    await name.fill(NEW_NAME);
    await screen.getByRole("button", { name: /Save/ }).first().click();

    await expect.poll(() => router.state.location.pathname).toBe("/customers");
  });

  it("should_open_a_page_path_built_from_the_saved_record", async () => {
    const { screen, router } = await renderShell(EDIT_PATH, {
      admin: admin(),
      forms: { customers: { afterSave: { path: "/customers/{id}/notes/{name}" } } },
    });
    const name = screen.getByLabelText("Name");
    await expect.element(name).toBeVisible();

    await name.fill(NEW_NAME);
    await screen.getByRole("button", { name: /Save/ }).first().click();

    await expect
      .poll(() => router.state.location.pathname)
      .toBe(`/customers/${String(CUSTOMER_ID)}/notes/${NEW_NAME}`);
  });

  it("should_fall_back_to_the_record_when_the_path_misses_a_value", async () => {
    const { screen, router } = await renderShell(EDIT_PATH, {
      admin: admin(),
      forms: {
        customers: { afterSave: { path: (record) => (record["draft"] ? "/x" : undefined) } },
      },
    });
    const name = screen.getByLabelText("Name");
    await expect.element(name).toBeVisible();

    await name.fill(NEW_NAME);
    await screen.getByRole("button", { name: /Save/ }).first().click();

    await expect
      .poll(() => router.state.location.pathname)
      .toBe(`/customers/${String(CUSTOMER_ID)}`);
  });

  it("should_open_the_page_path_after_a_create_in_the_list_dialog", async () => {
    const created = customer(CREATED_ID, { name: NEW_NAME, email: NEW_EMAIL });
    const { screen, router } = await renderShell("/customers", {
      admin: createTestAdmin([
        lumen.list("customers", [customer(CUSTOMER_ID)]),
        lumen.list("orders", []),
        http.post(`${LUMEN_BASE_URL}/customers`, () =>
          HttpResponse.json({ data: created }, { status: 201 }),
        ),
      ]),
      forms: { customers: { create: "dialog", afterSave: { path: "/customers/{id}/notes" } } },
    });

    await screen.getByRole("link", { name: /^New/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabelText("Name").fill(NEW_NAME);
    await dialog.getByLabelText("Email").fill(NEW_EMAIL);
    await dialog.getByRole("button", { name: /^Create/ }).click();

    await expect
      .poll(() => router.state.location.pathname)
      .toBe(`/customers/${String(CREATED_ID)}/notes`);
  });
});

describe("create from a filtered list", () => {
  function filteredAdmin(onCreate: (body: unknown) => void) {
    const created = customer(CREATED_ID, { name: NEW_NAME, email: NEW_EMAIL });
    return createTestAdmin(
      [
        lumen.list("customers", [customer(CUSTOMER_ID)]),
        lumen.list("orders", []),
        lumen.record("customers", () => created),
        http.post(`${LUMEN_BASE_URL}/customers`, async ({ request }) => {
          onCreate(await request.json());
          return HttpResponse.json({ data: created }, { status: 201 });
        }),
      ],
      { resources: { customers: { fields: { email: { default: NEW_EMAIL } } } } },
    );
  }

  it("should_keep_the_field_defaults_the_filters_leave_out", async () => {
    const sent: unknown[] = [];
    const { screen } = await renderShell(`/customers?f.name.eq=${encodeURIComponent(NEW_NAME)}`, {
      admin: filteredAdmin((body) => sent.push(body)),
      forms: { customers: { create: "dialog" } },
    });

    await screen.getByRole("link", { name: /^New/ }).click();
    const dialog = page.getByRole("dialog");

    await expect.element(dialog.getByLabelText("Name")).toHaveValue(NEW_NAME);
    await expect.element(dialog.getByLabelText("Email")).toHaveValue(NEW_EMAIL);
  });

  it("should_open_the_new_record_after_a_dialog_create_opened_by_address", async () => {
    const sent: unknown[] = [];
    const { router } = await renderShell(
      `/customers?f.name.eq=${encodeURIComponent(NEW_NAME)}&create=1`,
      {
        admin: filteredAdmin((body) => sent.push(body)),
        forms: { customers: { create: "dialog", afterSave: { to: "record" } } },
      },
    );

    const dialog = page.getByRole("dialog");
    await expect.element(dialog.getByLabelText("Name")).toHaveValue(NEW_NAME);
    await dialog.getByRole("button", { name: /^Create/ }).click();

    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]).toMatchObject({ name: NEW_NAME, email: NEW_EMAIL });
    await expect
      .poll(() => router.state.location.pathname)
      .toBe(`/customers/${String(CREATED_ID)}`);
  });
});

describe("prefill from the address", () => {
  it("should_prefill_only_the_allowed_fields_from_the_query", async () => {
    const { screen } = await renderShell(
      `/customers/new?name=${encodeURIComponent(NEW_NAME)}&email=${NEW_EMAIL}&phone=12345`,
      {
        admin: admin(),
        forms: { customers: { prefill: ["name", "email"] } },
      },
    );

    await expect.element(screen.getByLabelText("Name")).toHaveValue(NEW_NAME);
    await expect.element(screen.getByLabelText("Email")).toHaveValue(NEW_EMAIL);
    expect(
      [...document.querySelectorAll<HTMLInputElement>("form input")].map((input) => input.value),
    ).not.toContain("12345");
  });

  it("should_keep_the_defaults_of_the_fields_the_query_leaves_out", async () => {
    const { screen } = await renderShell(`/customers/new?name=${encodeURIComponent(NEW_NAME)}`, {
      admin: admin({ resources: { customers: { fields: { email: { default: NEW_EMAIL } } } } }),
      forms: { customers: { prefill: ["name"] } },
    });

    await expect.element(screen.getByLabelText("Name")).toHaveValue(NEW_NAME);
    await expect.element(screen.getByLabelText("Email")).toHaveValue(NEW_EMAIL);
  });

  it("should_ignore_the_query_without_a_prefill_list", async () => {
    const { screen } = await renderShell(`/customers/new?name=${encodeURIComponent(NEW_NAME)}`, {
      admin: admin(),
    });

    await expect.element(screen.getByLabelText("Name")).toHaveValue("");
  });
});
