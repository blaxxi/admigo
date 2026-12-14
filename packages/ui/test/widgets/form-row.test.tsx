import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { Button, FormField, FormRow, OperationForm, SegmentedControl } from "../../src";
import { axeViolations } from "../axe";
import { createTestAdmin } from "../factories";
import { LUMEN_BASE_URL } from "../msw/lumen";
import { emptyLists, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const TOLERANCE = 0.5;
const SKU_HINT = "17 characters, printed on the front panel";
const SKU_LIMIT = 17;
const LINE_GAP = 8;
const NARROW = 280;

type Overrides = Parameters<typeof createTestAdmin>[1];

function onPage(element: ReactNode, overrides: Overrides = {}) {
  return renderShell("/tool", {
    admin: createTestAdmin(
      [
        http.get(`${LUMEN_BASE_URL}/orders/:order/refund-rules`, () =>
          HttpResponse.json({ data: {} }),
        ),
        ...emptyLists(),
      ],
      overrides,
    ),
    pages: [{ path: "/tool", element }],
  });
}

function surfaceOf(element: Element): DOMRect {
  for (let node: Element | null = element; node !== null; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.borderTopWidth !== "0px" && style.borderTopStyle !== "none")
      return node.getBoundingClientRect();
  }
  return element.getBoundingClientRect();
}

function centerOf(box: DOMRect): number {
  return box.top + box.height / 2;
}

function expectSameBox(box: DOMRect, reference: DOMRect): void {
  expect(Math.abs(box.top - reference.top)).toBeLessThanOrEqual(TOLERANCE);
  expect(Math.abs(box.height - reference.height)).toBeLessThanOrEqual(TOLERANCE);
}

interface Lookup {
  readonly sku: string;
  readonly mode: string;
  readonly kind: string | null;
  readonly blind: boolean;
}

function LabelForm() {
  const form = useForm<Lookup>({
    defaultValues: { sku: "", mode: "auto", kind: null, blind: false },
  });
  return (
    <FormProvider {...form}>
      <FormRow label="Product label">
        <FormField
          name="sku"
          field={{
            type: "string",
            label: "SKU",
            description: SKU_HINT,
            constraints: { maxLength: SKU_LIMIT },
          }}
        />
        <FormField
          name="kind"
          field={{ type: "enum", label: "Kind", enumValues: ["a", "b", "c", "d", "e", "f"] }}
        />
        <FormField
          name="blind"
          field={{ type: "boolean", label: "Blind check", nullable: false }}
        />
        <SegmentedControl
          label="Style"
          options={[
            { value: "auto", label: "Auto" },
            { value: "maker", label: "Maker" },
          ]}
        />
        <Button type="button">Build</Button>
      </FormRow>
    </FormProvider>
  );
}

function Narrow() {
  const form = useForm<Lookup>({
    defaultValues: { sku: "", mode: "auto", kind: null, blind: false },
  });
  return (
    <FormProvider {...form}>
      <div style={{ inlineSize: NARROW }}>
        <FormRow label="Product label">
          <FormField name="sku" className="w-60" field={{ type: "string", label: "SKU" }} />
          <FormField
            name="kind"
            className="w-48"
            field={{ type: "enum", label: "Kind", enumValues: ["a", "b", "c", "d", "e", "f"] }}
          />
          <Button type="button">Build</Button>
          <Button type="button">Reset</Button>
        </FormRow>
      </div>
    </FormProvider>
  );
}

describe("FormRow", () => {
  it("should_line_every_control_up_on_the_input_box_when_fields_have_labels_and_hints", async () => {
    await onPage(<LabelForm />);

    const sku = page.getByRole("textbox", { name: "SKU" });
    await expect.element(sku).toBeVisible();
    const input = surfaceOf(sku.element());
    const select = surfaceOf(page.getByRole("combobox", { name: "Kind" }).element());
    const toggle = surfaceOf(page.getByRole("group", { name: "Style" }).element());
    const button = page.getByRole("button", { name: "Build" }).element().getBoundingClientRect();
    const switcher = page.getByRole("switch", { name: "Blind check" }).element();

    expectSameBox(select, input);
    expectSameBox(toggle, input);
    expectSameBox(button, input);
    expect(
      Math.abs(centerOf(switcher.getBoundingClientRect()) - centerOf(input)),
    ).toBeLessThanOrEqual(TOLERANCE);
    expect(page.getByText(SKU_HINT).element().getBoundingClientRect().height).toBeLessThanOrEqual(
      1,
    );
    await expect.element(page.getByRole("img", { name: "About SKU" })).toBeVisible();
    expect(await axeViolations()).toEqual([]);
  });

  it("should_keep_the_character_count_hidden_until_focus_and_take_the_limit_from_the_field", async () => {
    await onPage(<LabelForm />);

    const count = page.getByText(`0/${String(SKU_LIMIT)}`);
    await expect.element(count).not.toBeVisible();
    await page.getByRole("textbox", { name: "SKU" }).click();

    await expect.element(count).toBeVisible();
  });

  it("should_align_the_submit_with_the_input_when_an_operation_form_is_a_row", async () => {
    await onPage(
      <OperationForm operation="orders.refundRules" layout="row" submitLabel="Report" />,
      { operations: { "orders.refundRules": { fields: { order: { description: SKU_HINT } } } } },
    );

    const order = page.getByRole("textbox", { name: "Order" });
    await expect.element(order).toBeVisible();
    const report = page.getByRole("button", { name: "Report" }).element().getBoundingClientRect();

    expectSameBox(report, surfaceOf(order.element()));
  });

  it("should_push_only_controls_on_a_wrapped_line_that_has_a_labeled_field", async () => {
    await onPage(<Narrow />);

    const kind = page.getByRole("combobox", { name: "Kind" });
    await expect.element(kind).toBeVisible();
    const select = surfaceOf(kind.element());
    const build = page.getByRole("button", { name: "Build" }).element().getBoundingClientRect();
    const reset = page.getByRole("button", { name: "Reset" }).element().getBoundingClientRect();

    expectSameBox(build, select);
    expect(reset.top).toBeGreaterThan(build.bottom);
    expect(Math.abs(reset.top - build.bottom - LINE_GAP)).toBeLessThanOrEqual(TOLERANCE);
  });
});
