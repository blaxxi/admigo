import { AdminError } from "@admigo/core";
import type { FieldDef } from "@admigo/core";
import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { RecordForm } from "../../../src/features/edit-record";
import { axeViolations } from "../../axe";
import { createTestAdmin, customer, order } from "../../factories";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

type Submit = (values: Record<string, unknown>) => Promise<unknown>;

const MOBILE = { label: "mobile", number: "+16078557250" };
const WORK = { label: "work", number: "+442079460001" };
const GITHUB = { network: "github", url: "https://github.com/amara" };
const WEBSITE = { network: "website", url: "https://amara.dev" };
const SERVER_MESSAGE = "This number is already taken.";
const MAX_PHONES = 5;
const NARROW_PX = 240;

function labelOf(field: FieldDef): string {
  return field.label;
}

async function customerForm(onSubmit: Submit, overrides: Readonly<Record<string, unknown>> = {}) {
  const admin = createTestAdmin();
  const resource = admin.resource("customers");
  const screen = await renderWithProviders(
    <RecordForm
      form={resource.form("update")}
      record={customer(1, { phone: null, ...overrides })}
      recordId={1}
      titleField="name"
      fieldLabel={labelOf}
      enumLabel={(_field, value) => String(value)}
      submitLabel="Save changes"
      onSubmit={onSubmit}
    />,
    { admin },
  );
  return screen;
}

async function orderForm(onSubmit: Submit, refunds: readonly Record<string, unknown>[]) {
  const admin = createTestAdmin([], {
    resources: { orders: { fields: { refunds: { readOnly: false, absentFrom: [] } } } },
  });
  const resource = admin.resource("orders");
  return renderWithProviders(
    <RecordForm
      form={resource.form("update")}
      record={order(1, { refunds })}
      recordId={1}
      titleField="id"
      fieldLabel={labelOf}
      enumLabel={(_field, value) => String(value)}
      submitLabel="Save changes"
      onSubmit={onSubmit}
    />,
    { admin },
  );
}

function items(name: string): HTMLElement[] {
  return [
    ...document.querySelectorAll<HTMLElement>(
      `[data-repeater="${name}"] [data-slot="repeater-item"]`,
    ),
  ];
}

function submittedOf(onSubmit: ReturnType<typeof vi.fn<Submit>>): Record<string, unknown> {
  return onSubmit.mock.calls[0]?.[0] ?? {};
}

describe("repeater", () => {
  it("should_add_a_phone_with_a_label_and_a_number_typed_for_the_country", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await customerForm(onSubmit);

    await screen.getByRole("button", { name: "Add phone" }).click();
    await screen.getByRole("combobox", { name: "Phones 1 label" }).click();
    await screen.getByRole("option", { name: "work" }).click();
    await screen.getByRole("textbox", { name: "Phones 1 number" }).fill("6078557250");
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    expect(submittedOf(onSubmit)["phones"]).toEqual([{ label: "work", number: "+16078557250" }]);
  });

  it("should_write_an_acronym_part_caption_in_capitals", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    await customerForm(onSubmit, { socials: [GITHUB, WEBSITE] });

    await expect
      .poll(() =>
        [...document.querySelectorAll('[data-repeater="socials"] span')].map(
          (caption) => caption.textContent,
        ),
      )
      .toContain("URL");
  });

  it("should_keep_an_acronym_part_in_capitals_in_the_hidden_label", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    await customerForm(onSubmit, { socials: [GITHUB, WEBSITE] });

    await expect
      .poll(() =>
        [...document.querySelectorAll('[data-repeater="socials"] label.sr-only')].map(
          (label) => label.textContent,
        ),
      )
      .toContain("Socials 1 URL");
  });

  it("should_remove_an_item_and_submit_the_rest", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await customerForm(onSubmit, { phones: [MOBILE, WORK] });

    await screen.getByRole("button", { name: "Remove phones 1" }).click();
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    expect(submittedOf(onSubmit)["phones"]).toEqual([WORK]);
  });

  it("should_reorder_items_with_the_keyboard", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await customerForm(onSubmit, { socials: [GITHUB, WEBSITE] });

    const handle = screen.getByRole("button", { name: "Move socials 1" }).element();
    handle.scrollIntoView({ block: "center" });
    handle.focus();
    await userEvent.keyboard(" ");
    await userEvent.keyboard("{ArrowDown}");
    await expect.poll(() => document.body.textContent).toContain("Moved to position 2");
    await userEvent.keyboard(" ");
    await expect
      .poll(() => items("socials")[0]?.querySelector<HTMLInputElement>('input[type="url"]')?.value)
      .toBe("https://amara.dev");
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    expect(submittedOf(onSubmit)["socials"]).toEqual([WEBSITE, GITHUB]);
  });

  it("should_show_a_server_error_under_the_item_it_points_to", async () => {
    const onSubmit = vi.fn<Submit>(async () => {
      throw new AdminError("validation", "Invalid", {
        fieldErrors: { "phones.1.number": [SERVER_MESSAGE] },
      });
    });
    const screen = await customerForm(onSubmit, { phones: [MOBILE, WORK] });

    await screen.getByRole("button", { name: "Remove phones 1" }).click();
    await screen.getByRole("button", { name: "Add phone" }).click();
    await screen.getByRole("textbox", { name: "Phones 2 number" }).fill("2079460002");
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.poll(() => items("phones")[1]?.textContent ?? "").toContain(SERVER_MESSAGE);
    expect(items("phones")[0]?.textContent).not.toContain(SERVER_MESSAGE);
  });

  it("should_stop_offering_more_items_at_the_declared_maximum", async () => {
    const phones = Array.from({ length: MAX_PHONES }, (_, index) => ({
      label: "home",
      number: `+4420794600${String(index).padStart(2, "0")}`,
    }));
    const screen = await customerForm(
      vi.fn<Submit>(async () => undefined),
      { phones },
    );

    await expect.poll(() => items("phones").length).toBe(MAX_PHONES);
    expect(screen.getByRole("button", { name: "Add phone" }).query()).toBeNull();
  });

  it("should_wrap_the_parts_of_an_item_inside_a_narrow_form", async () => {
    await page.viewport(NARROW_PX, 800);
    await customerForm(
      vi.fn<Submit>(async () => undefined),
      { phones: [MOBILE, WORK] },
    );
    await expect.poll(() => items("phones").length).toBe(2);

    for (const item of items("phones")) {
      const edge = item.getBoundingClientRect().right;
      for (const control of item.querySelectorAll("button, input")) {
        expect(control.getBoundingClientRect().right).toBeLessThanOrEqual(edge + 1);
      }
    }
  });

  it("should_label_item_parts_and_keep_server_managed_ones_out_of_reach", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const refund = { id: 48, amount: 35, reason: "Damaged", created_at: "2026-11-03T09:00:00Z" };
    await orderForm(onSubmit, [refund]);
    const [row] = items("refunds");
    await expect.poll(() => row?.textContent ?? "").toContain("Amount");

    const inputs = [...(row?.querySelectorAll<HTMLInputElement>("input") ?? [])];
    expect(inputs.map((input) => input.value)).not.toContain("48");
    expect(row?.textContent).toContain("Reason");
  });

  it("should_give_a_free_text_part_the_room_its_text_needs", async () => {
    await page.viewport(1440, 900);
    const refund = { id: 48, amount: 35, reason: "Order status changed to refunded by support" };
    await orderForm(
      vi.fn<Submit>(async () => undefined),
      [refund],
    );
    const [row] = items("refunds");
    await expect.poll(() => row?.querySelectorAll("input").length ?? 0).toBeGreaterThan(1);

    const reason = [...(row?.querySelectorAll<HTMLInputElement>("input") ?? [])].find(
      (input) => input.value === refund.reason,
    );
    expect(reason?.scrollWidth).toBeLessThanOrEqual(reason?.clientWidth ?? 0);
  });

  it("should_have_no_accessibility_violations_with_items", async () => {
    await customerForm(
      vi.fn<Submit>(async () => undefined),
      {
        phones: [MOBILE],
        socials: [GITHUB],
      },
    );
    await expect.poll(() => items("socials").length).toBe(1);

    expect(await axeViolations()).toEqual([]);
  });
});
