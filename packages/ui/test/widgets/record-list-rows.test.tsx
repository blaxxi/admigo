import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import type { ReactElement } from "react";
import { RecordList } from "../../src";
import type { RecordListProps } from "../../src";
import { createTestAdmin, product } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const PRODUCTS = [
  product(1, { status: "active", category_id: 3 }),
  product(2, { status: "draft", category_id: 4 }),
];

function admin() {
  return createTestAdmin([lumen.list("products", PRODUCTS)], {
    resources: {
      products: {
        fields: { status: { enumLabels: { active: "On sale", draft: "Being written" } } },
      },
    },
  });
}

async function show(props: Omit<RecordListProps, "resource">): Promise<void> {
  function Home(): ReactElement {
    return <RecordList resource="products" {...props} />;
  }
  await renderShell("/", { admin: admin(), home: Home });
}

function rows(): readonly HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-slot="record-list-row"]')];
}

describe("RecordList rows", () => {
  it("should_draw_two_line_rows_with_a_labeled_secondary_and_a_trailing_value", async () => {
    await show({
      variant: "rows",
      label: "Catalog",
      secondary: "{status} · category {category_id}",
      trailing: "status",
    });

    await expect.poll(() => rows().length).toBe(PRODUCTS.length);
    const [first] = rows();
    expect(first?.textContent).toContain("Product 1");
    expect(first?.querySelector('[data-slot="record-list-secondary"]')?.textContent).toBe(
      "On sale · category 3",
    );
    expect(first?.querySelector('[data-slot="record-list-trailing"]')?.textContent).toContain(
      "On sale",
    );
    await expect.element(page.getByRole("link", { name: /Product 1/ })).toBeVisible();
  });

  it("should_show_the_total_and_a_footer_link_with_its_own_label", async () => {
    await show({ label: "Catalog", count: true, footer: { label: "Open in Catalog" } });

    const list = page.getByRole("region", { name: "Catalog" });
    await expect.element(list.getByRole("link", { name: "Open in Catalog" })).toBeVisible();
    await expect.element(list.getByRole("heading", { name: "Catalog" })).toBeVisible();
    await expect
      .poll(() => list.element().querySelector("header")?.textContent)
      .toBe(`Catalog${String(PRODUCTS.length)}`);
    expect(list.getByRole("link", { name: "View all" }).query()).toBeNull();
  });

  it("should_keep_the_label_for_screen_readers_only_without_a_heading", async () => {
    await show({ label: "Catalog", heading: false });

    await expect.element(page.getByRole("region", { name: "Catalog" })).toBeVisible();
    expect(page.getByRole("heading", { name: "Catalog" }).query()).toBeNull();
  });

  it("should_add_widget_columns_computed_from_the_row", async () => {
    await show({
      label: "Catalog",
      columns: ["status", { id: "code", label: "Code", render: (row) => `P-${String(row["id"])}` }],
    });

    await expect.element(page.getByRole("columnheader", { name: "Code" })).toBeVisible();
    await expect.element(page.getByText("P-2")).toBeVisible();
  });
});
