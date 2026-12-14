import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { FieldInput } from "../../src/features/edit-record/ui/field-input";
import { createTestAdmin } from "../factories";
import { lumen } from "../msw/lumen";
import { renderWithProviders } from "../render";
import { emptyLists, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const CATEGORIES = [
  { id: 1, name: "Lighting", parent_id: null },
  { id: 2, name: "Desk lamps", parent_id: 1 },
  { id: 3, name: "Brass desk lamps", parent_id: 2 },
  { id: 4, name: "Floor lamps", parent_id: 1 },
];
const DESK = CATEGORIES[1] ?? {};

function admin(exclude: "self" | "self-and-descendants") {
  return createTestAdmin(
    [lumen.list("categories", CATEGORIES), lumen.record("categories", () => DESK), ...emptyLists()],
    {
      resources: {
        categories: {
          operations: { update: true },
          fields: {
            parent_id: {
              label: "Parent",
              type: "relation",
              relation: { resource: "categories", kind: "belongsTo", exclude },
            },
          },
        },
      },
    },
  );
}

async function offered(exclude: "self" | "self-and-descendants"): Promise<string> {
  const { screen } = await renderShell("/categories/2/edit", { admin: admin(exclude) });
  await expect.poll(() => document.querySelector('[data-slot="record-picker"]')).not.toBeNull();
  document.querySelector<HTMLElement>('[data-slot="record-picker"]')?.click();
  await expect.element(screen.getByRole("combobox")).toHaveFocus();
  await userEvent.keyboard("lamps");
  await expect.element(screen.getByRole("treeitem", { name: /Floor lamps/u })).toBeVisible();
  return [...document.querySelectorAll('[role="treeitem"]')]
    .map((item) => item.textContent)
    .join("|");
}

describe("option constraints", () => {
  it("should_leave_the_record_and_its_children_out_of_its_parent_picker", async () => {
    const names = await offered("self-and-descendants");

    expect(names).not.toMatch(/Desk lamps|Brass/u);
  });

  it("should_leave_only_the_record_out_when_children_may_be_picked", async () => {
    const names = await offered("self");

    expect(names).toMatch(/Brass desk lamps/u);
    expect(names.split("|").some((item) => /(^|› )Desk lamps$/u.test(item.trim()))).toBe(false);
  });
});

describe("option sources in forms", () => {
  it("should_offer_static_options_and_disable_the_ones_its_rule_matches", async () => {
    const screen = await renderWithProviders(
      <FieldInput
        id="agency"
        field={{
          name: "agency",
          label: "Agency",
          type: "string",
          nullable: true,
          readOnly: false,
          required: false,
          options: {
            kind: "static",
            options: [
              { value: "north", label: "North" },
              { value: "south", label: "South" },
            ],
            disabledWhen: { field: "value", op: "eq", value: "south" },
          },
        }}
        value={null}
        invalid={false}
        describedBy={undefined}
        compact={false}
        enumLabel={String}
        onChange={() => undefined}
        onBlur={() => undefined}
      />,
    );

    await screen.getByRole("combobox").click();

    await expect.element(screen.getByRole("option", { name: "North" })).toBeVisible();
    await expect
      .element(screen.getByRole("option", { name: "South" }))
      .toHaveAttribute("aria-disabled", "true");
  });

  it("should_leave_out_the_static_options_its_hidden_rule_matches", async () => {
    const screen = await renderWithProviders(
      <FieldInput
        id="agency"
        field={{
          name: "agency",
          label: "Agency",
          type: "string",
          nullable: true,
          readOnly: false,
          required: false,
          options: {
            kind: "static",
            options: [
              { value: "north", label: "North" },
              { value: "south", label: "South" },
            ],
            hiddenWhen: { field: "value", op: "eq", valueField: "$form.home" },
          },
        }}
        values={{ home: "south" }}
        value={null}
        invalid={false}
        describedBy={undefined}
        compact={false}
        enumLabel={String}
        onChange={() => undefined}
        onBlur={() => undefined}
      />,
    );

    await screen.getByRole("combobox").click();

    await expect.element(screen.getByRole("option", { name: "North" })).toBeVisible();
    expect(screen.getByRole("option", { name: "South" }).query()).toBeNull();
  });
});
