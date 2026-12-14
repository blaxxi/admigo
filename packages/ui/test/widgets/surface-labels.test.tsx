import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { createTestAdmin, product } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const SURFACES = {
  list: { label: "State" },
  filter: { label: "Product state", enumLabels: { active: "On sale" } },
  form: { label: "Publication status", enumLabels: { active: "Live on the shop" } },
  record: { label: "Current state" },
};

afterEach(() => cleanup());

function admin() {
  return createTestAdmin(
    [
      lumen.list("products", [product(4)]),
      lumen.record("products", () => product(4)),
      lumen.list("categories", []),
      lumen.list("tags", []),
    ],
    { resources: { products: { fields: { status: { label: "Status", surfaces: SURFACES } } } } },
  );
}

function text(selector: string): string {
  return [...document.querySelectorAll(selector)].map((node) => node.textContent ?? "").join("|");
}

describe("labels per surface", () => {
  it("should_name_the_column_and_the_filter_chip_by_their_own_labels", async () => {
    await renderShell("/products?f.status.eq=active", { admin: admin() });

    await expect
      .poll(() => text('th[data-col="status"] [data-slot="header-label"]'))
      .toContain("State");
    await expect.poll(() => text('[data-slot="filter-chip"]')).toContain("Product state");
    expect(text('[data-slot="filter-chip"]')).toContain("On sale");
  });

  it("should_label_the_form_input_and_its_options_by_the_form_labels", async () => {
    await renderShell("/products/new", { admin: admin() });

    const label = () =>
      [...document.querySelectorAll("label")].find(
        (candidate) => candidate.textContent === "Publication status",
      );
    await expect.poll(label).toBeDefined();
    document.getElementById(label()?.htmlFor ?? "")?.click();
    await expect.poll(() => document.body.textContent).toContain("Live on the shop");
  });

  it("should_name_the_record_fact_by_the_record_label", async () => {
    await renderShell("/products/4", { admin: admin() });

    await expect.poll(() => text("dt")).toContain("Current state");
  });
});
