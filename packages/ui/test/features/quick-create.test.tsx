import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { RecordForm } from "../../src/features/edit-record";
import { createTestAdmin, customer, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import type { LumenRecord } from "../msw/lumen";
import { renderWithProviders } from "../render";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const SHEET_PX = 480;
const READ_ONLY_IDS = {
  resources: {
    customers: { fields: { id: { readOnly: true } } },
    orders: { fields: { customer_id: { readOnly: false, absentFrom: [] } } },
  },
};
const NEW_NAME = "Grace Hopper";
const NEW_EMAIL = "grace@example.test";
const TAG_NAME = "Limited";

describe("quick create", () => {
  it("should_create_a_record_in_a_sheet_from_the_list_and_stay_on_the_list", async () => {
    const sent: unknown[] = [];
    const create = http.post(`${LUMEN_BASE_URL}/customers`, async ({ request }) => {
      sent.push(await request.json());
      return HttpResponse.json({ data: customer(9, { name: NEW_NAME }) }, { status: 201 });
    });
    const admin = createTestAdmin([create, lumen.list("customers", [customer(1)])], READ_ONLY_IDS);
    const { screen, router } = await renderShell("/customers", { admin });

    await expect
      .element(screen.getByRole("link", { name: /^New/ }))
      .toHaveAttribute("href", "/customers/new");
    await screen.getByRole("button", { name: "Quick create" }).click();

    const sheet = page.getByRole("dialog");
    await expect.element(sheet).toBeVisible();
    await expect
      .poll(() => Math.round(sheet.element().getBoundingClientRect().width))
      .toBe(SHEET_PX);
    const app = document.querySelector('[data-slot="app-header"]')?.getBoundingClientRect();
    await expect
      .poll(() =>
        Math.round(sheet.element().querySelector("header")?.getBoundingClientRect().bottom ?? 0),
      )
      .toBe(Math.round(app?.bottom ?? -1));
    expect(sheet.getByLabelText("Phone").query()).toBeNull();
    await expect
      .element(sheet.getByRole("link", { name: "More fields" }))
      .toHaveAttribute("href", "/customers/new");
    await sheet.getByLabelText("Name").fill(NEW_NAME);
    await sheet.getByLabelText("Email").fill(NEW_EMAIL);
    await sheet.getByRole("button", { name: /^Create/ }).click();

    await expect.poll(() => sent).toEqual([{ name: NEW_NAME, email: NEW_EMAIL }]);
    await expect.element(sheet).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/customers");
  });

  it("should_create_a_record_of_a_small_form_in_a_dialog_from_new", async () => {
    const sent: unknown[] = [];
    const create = http.post(`${LUMEN_BASE_URL}/tags`, async ({ request }) => {
      sent.push(await request.json());
      return HttpResponse.json({ data: { id: 9, name: TAG_NAME, color: null } }, { status: 201 });
    });
    const admin = createTestAdmin([create, lumen.list("tags", [])]);
    const { screen, router } = await renderShell("/tags", { admin });

    await screen.getByRole("link", { name: /^New/ }).click();

    const dialog = page.getByRole("dialog");
    await expect.element(dialog).toBeVisible();
    expect(dialog.element().getAttribute("data-slot")).toBe("quick-create-dialog");
    expect(router.state.location.pathname).toBe("/tags");
    expect(screen.getByRole("button", { name: "Quick create" }).query()).toBeNull();
    await dialog.getByLabelText("Name").fill(TAG_NAME);
    await dialog.getByRole("button", { name: /^Create/ }).click();

    await expect.poll(() => sent).toMatchObject([{ name: TAG_NAME }]);
    await expect.element(dialog).not.toBeInTheDocument();
  });

  it("should_explain_a_create_failure_with_the_create_operation_copy_on_its_field", async () => {
    const taken = http.post(`${LUMEN_BASE_URL}/tags`, () =>
      HttpResponse.json({ message: "Conflict" }, { status: 409 }),
    );
    const admin = createTestAdmin([taken, lumen.list("tags", [])], {
      operations: {
        "tags.store": {
          errors: { "409": { message: "This tag name is taken", field: "name" } },
        },
      },
    });
    const { screen } = await renderShell("/tags", { admin });

    await screen.getByRole("link", { name: /^New/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabelText("Name").fill(TAG_NAME);
    await dialog.getByRole("button", { name: /^Create/ }).click();

    await expect.element(dialog.getByText("This tag name is taken")).toBeVisible();
    await expect.element(dialog.getByLabelText("Name")).toHaveAttribute("aria-invalid", "true");
  });

  it("should_start_typing_in_the_first_field_of_a_small_form", async () => {
    const admin = createTestAdmin([lumen.list("tags", [])]);
    const { screen } = await renderShell("/tags", { admin });

    await screen.getByRole("link", { name: /^New/ }).click();

    const dialog = page.getByRole("dialog");
    await expect.element(dialog.getByLabelText("Name")).toHaveFocus();
  });

  it("should_open_the_full_create_page_for_a_larger_form", async () => {
    const admin = createTestAdmin([lumen.list("customers", [customer(1)])], READ_ONLY_IDS);
    const { screen, router } = await renderShell("/customers", { admin });

    await screen.getByRole("link", { name: /^New/ }).click();

    await expect.poll(() => router.state.location.pathname).toBe("/customers/new");
  });

  it("should_open_a_larger_form_in_a_dialog_when_the_resource_asks", async () => {
    const admin = createTestAdmin([lumen.list("customers", [customer(1)])], READ_ONLY_IDS);
    const { screen, router } = await renderShell("/customers", {
      admin,
      forms: { customers: { create: "dialog" } },
    });

    await screen.getByRole("link", { name: /^New/ }).click();

    await expect.element(page.getByRole("dialog")).toBeVisible();
    await expect.element(page.getByRole("dialog").getByLabelText("Phone")).toBeVisible();
    expect(router.state.location.pathname).toBe("/customers");
  });

  it("should_keep_the_create_dialog_submit_disabled_until_the_form_is_valid", async () => {
    const admin = createTestAdmin([lumen.list("customers", [customer(1)])], READ_ONLY_IDS);
    await renderShell("/customers", {
      admin,
      forms: { customers: { create: "dialog", submitWhen: "valid" } },
    });

    await page.getByRole("link", { name: /^New/ }).click();
    const dialog = page.getByRole("dialog");
    const submit = dialog.getByRole("button", { name: /^Create/ });
    await expect.element(submit).toBeDisabled();
    await dialog.getByLabelText(/^Name/).fill(NEW_NAME);
    await dialog.getByLabelText(/^Email/).fill(NEW_EMAIL);

    await expect.element(submit).toBeEnabled();
  });

  it("should_enable_the_create_dialog_submit_once_its_submit_rule_holds", async () => {
    const admin = createTestAdmin([lumen.list("customers", [customer(1)])], READ_ONLY_IDS);
    await renderShell("/customers", {
      admin,
      forms: {
        customers: {
          create: "dialog",
          submitWhen: { when: { field: "name", op: "notEmpty" } },
        },
      },
    });

    await page.getByRole("link", { name: /^New/ }).click();
    const dialog = page.getByRole("dialog");
    const submit = dialog.getByRole("button", { name: /^Create/ });
    await expect.element(submit).toBeDisabled();
    await dialog.getByLabelText(/^Name/).fill(NEW_NAME);
    await expect.element(submit).toBeEnabled();
    await submit.click();

    await expect.element(dialog.getByLabelText(/^Email/)).toHaveAttribute("aria-invalid", "true");
  });

  it("should_word_the_error_summary_of_a_resource_form_with_its_copy", async () => {
    const admin = createTestAdmin([lumen.list("customers", [customer(1)])], READ_ONLY_IDS);
    await renderShell("/customers", {
      admin,
      forms: {
        customers: { create: "dialog", copy: { invalid: "Review the highlighted fields." } },
      },
    });

    await page.getByRole("link", { name: /^New/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: /^Create/ }).click();

    await expect.element(dialog.getByText("Review the highlighted fields.")).toBeVisible();
  });

  it("should_lay_the_create_dialog_out_like_the_create_page", async () => {
    const admin = createTestAdmin([lumen.list("customers", [customer(1)])], READ_ONLY_IDS);
    await renderShell("/customers", {
      admin,
      forms: {
        customers: {
          create: "dialog",
          layout: "steps",
          sections: [
            { title: "Person", fields: ["name", "phones", "socials"] },
            { title: "Contact", fields: ["email", "phone"] },
          ],
          oneOf: [
            {
              label: "Reach by",
              options: [
                { label: "Email", fields: ["email"] },
                { label: "Phone call", fields: ["phone"] },
              ],
            },
          ],
        },
      },
    });

    await page.getByRole("link", { name: /^New/ }).click();
    const dialog = page.getByRole("dialog");

    await expect
      .element(dialog.getByRole("tab", { name: "1. Person" }))
      .toHaveAttribute("aria-selected", "true");
    await dialog.getByRole("tab", { name: "2. Contact" }).click();
    await expect.element(dialog.getByRole("group", { name: "Reach by" })).toBeVisible();
    await expect.element(dialog.getByLabelText("Email")).toBeVisible();
    expect(dialog.getByLabelText("Phone", { exact: true }).query()).toBeNull();
  });

  it("should_group_the_create_dialog_under_the_declared_sections", async () => {
    const admin = createTestAdmin([lumen.list("customers", [customer(1)])], READ_ONLY_IDS);
    await renderShell("/customers", {
      admin,
      forms: {
        customers: {
          create: "dialog",
          sections: [{ title: "Contact", fields: ["email", "phone"] }],
        },
      },
    });

    await page.getByRole("link", { name: /^New/ }).click();
    const dialog = page.getByRole("dialog");

    await expect.element(dialog.getByRole("heading", { name: "Contact" })).toBeVisible();
  });

  it("should_create_a_related_record_from_the_picker_and_select_it", async () => {
    const customers: LumenRecord[] = [customer(1, { name: "Ada Lovelace" })];
    const create = http.post(`${LUMEN_BASE_URL}/customers`, async ({ request }) => {
      const body = await request.json();
      const created = customer(9, typeof body === "object" && body !== null ? body : {});
      customers.push(created);
      return HttpResponse.json({ data: created }, { status: 201 });
    });
    const admin = createTestAdmin([create, lumen.list("customers", customers)], READ_ONLY_IDS);
    const onSubmit = vi.fn<(values: Record<string, unknown>) => Promise<undefined>>(
      async () => undefined,
    );
    const screen = await renderWithProviders(
      <RecordForm
        form={admin.resource("orders").form("update")}
        record={order(1, { customer_id: 1 })}
        only={["customer_id"]}
        fieldLabel={(field) => field.label}
        enumLabel={(_field, value) => String(value)}
        submitLabel="Save changes"
        onSubmit={onSubmit}
      />,
      { admin },
    );

    await screen.getByLabelText(/Customer/).click();
    await userEvent.keyboard(NEW_NAME);
    await page.getByRole("button", { name: `Create “${NEW_NAME}”` }).click();
    const sheet = page.getByRole("dialog");
    await expect.element(sheet.getByLabelText("Name")).toHaveValue(NEW_NAME);
    await sheet.getByLabelText("Email").fill(NEW_EMAIL);
    await sheet.getByRole("button", { name: /^Create/ }).click();

    await expect
      .poll(() => document.querySelector('[data-slot="record-picker"]')?.textContent)
      .toContain(NEW_NAME);
    await screen.getByRole("button", { name: /Save changes/ }).click();
    await expect.poll(() => onSubmit.mock.calls[0]?.[0]).toMatchObject({ customer_id: 9 });
  });
});
