import type { FieldDef } from "@admigo/core";
import { describe, expect, it, vi } from "vitest";
import { RecordForm } from "../../../src/features/edit-record";
import { createTestAdmin, product } from "../../factories";
import { http, HttpResponse } from "msw";
import { LUMEN_BASE_URL, lumen } from "../../msw/lumen";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const ARCHIVED = { field: "$picked.category_id.archived", op: "eq", value: true } as const;
const CATEGORIES = [
  { id: 1, name: "Lighting", parent_id: null, archived: false },
  { id: 2, name: "Old stock", parent_id: null, archived: true },
];
const RULED = {
  resources: {
    categories: { fields: { archived: { type: "boolean" as const } } },
    products: {
      fields: {
        category_id: {
          type: "relation" as const,
          relation: { resource: "categories", kind: "belongsTo" as const },
        },
        price: { type: "money" as const, visibleWhen: { not: ARCHIVED } },
        status: { disabledWhen: ARCHIVED },
      },
    },
  },
};
const NOTICES = {
  forms: {
    products: {
      notices: [{ when: ARCHIVED, title: "This category is archived", blocksSubmit: true }],
    },
  },
};

function labelOf(field: FieldDef): string {
  return field.label;
}

async function productForm(categoryId: number) {
  const admin = createTestAdmin(
    [
      lumen.list("categories", CATEGORIES),
      http.get(`${LUMEN_BASE_URL}/categories/:id`, ({ params }) =>
        HttpResponse.json({ data: CATEGORIES.find((row) => String(row.id) === params.id) ?? {} }),
      ),
    ],
    RULED,
  );
  const resource = admin.resource("products");
  return renderWithProviders(
    <RecordForm
      form={resource.form("update")}
      record={product(1, { price: 10, category_id: categoryId })}
      resource="products"
      titleField="name"
      fieldLabel={labelOf}
      enumLabel={(_field, value) => String(value)}
      submitLabel="Save changes"
      onSubmit={vi.fn(async () => undefined)}
    />,
    { admin, settings: NOTICES },
  );
}

describe("form rules over the picked record", () => {
  it("should_warn_hide_and_disable_while_the_picked_record_matches", async () => {
    const screen = await productForm(2);

    await expect.element(screen.getByText("This category is archived")).toBeVisible();
    expect(document.querySelector('[data-slot="field-disabled"]')).not.toBeNull();
    expect(screen.getByRole("textbox", { name: "Price" }).query()).toBeNull();
    await expect.element(screen.getByRole("button", { name: /Save changes/ })).toBeDisabled();
  });

  it("should_show_everything_when_the_picked_record_does_not_match", async () => {
    const screen = await productForm(1);

    await expect.element(screen.getByRole("textbox", { name: "Price" })).toBeVisible();
    expect(screen.getByText("This category is archived").query()).toBeNull();
    expect(document.querySelector('[data-slot="field-disabled"]')).toBeNull();
  });
});
