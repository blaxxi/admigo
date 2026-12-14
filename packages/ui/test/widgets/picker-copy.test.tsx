import type { FieldDef } from "@admigo/core";
import type { ReactNode } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { FormField } from "../../src";
import { createTestAdmin, customer } from "../factories";
import { lumen } from "../msw/lumen";
import { emptyLists, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

type Picker = NonNullable<FieldDef["picker"]>;

const ADA = customer(4, { name: "Ada Park", email: "ada@example.test" });
const BEN = customer(5, { name: "Ben Ray", email: "ben@example.test" });
const COPY: Picker = {
  label: "{name} · {email}",
  labelWhen: [{ when: { field: "id", op: "eq", value: 4 }, suffix: " (default)" }],
  empty: {
    title: "No ready customers yet",
    filtered: "No ready customers match your search.",
  },
  create: false,
};

afterEach(() => cleanup());

function Tool({ picker }: { readonly picker: Picker }): ReactNode {
  const form = useForm<{ customer_id: number | null }>({ defaultValues: { customer_id: null } });
  return (
    <FormProvider {...form}>
      <FormField
        name="customer_id"
        field={{
          type: "relation",
          label: "Customer",
          relation: { resource: "customers", kind: "belongsTo" },
          picker,
        }}
      />
    </FormProvider>
  );
}

function onPage(picker: Picker, rows: readonly Record<string, unknown>[]) {
  return renderShell("/tool", {
    admin: createTestAdmin([lumen.list("customers", rows), ...emptyLists()]),
    pages: [{ path: "/tool", element: <Tool picker={picker} /> }],
  });
}

function status(): string {
  return document.querySelector('[data-slot="options-status"]')?.textContent ?? "";
}

describe("picker copy", () => {
  it("should_word_each_option_by_the_label_template_and_its_suffix_rules", async () => {
    const { screen } = await onPage(COPY, [ADA, BEN]);

    await screen.getByLabelText("Customer").click();

    await expect
      .element(screen.getByRole("option", { name: "Ada Park · ada@example.test (default)" }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("option", { name: "Ben Ray · ben@example.test" }))
      .toBeVisible();
  });

  it("should_leave_out_the_create_option_when_create_is_false", async () => {
    const { screen } = await onPage(COPY, [ADA]);

    await screen.getByLabelText("Customer").click();

    await expect.element(screen.getByRole("option", { name: /Ada Park/ })).toBeVisible();
    expect(document.querySelector('[data-slot="create-option"]')).toBeNull();
  });

  it("should_show_the_picker_empty_copy_when_there_is_nothing_to_pick", async () => {
    const { screen } = await onPage(COPY, []);

    await screen.getByLabelText("Customer").click();

    await expect.poll(status).toContain("No ready customers yet");
    await userEvent.keyboard("zed");
    await expect.poll(status).toContain("No ready customers match your search.");
  });
});
