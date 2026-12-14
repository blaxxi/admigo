import type { ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { FactValue } from "../../src/widgets/record-view/ui/record-header";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const SLUG = "walnut-sideboard-extension";
const UUID = "10000000-0000-4000-8000-000000002417";

function products(): ResourceDef {
  return {
    name: "products",
    label: "Products",
    path: "/products",
    idField: "slug",
    fields: [
      {
        name: "slug",
        type: "string",
        label: "Slug",
        nullable: false,
        readOnly: true,
        required: true,
      },
      {
        name: "name",
        type: "string",
        label: "Name",
        nullable: false,
        readOnly: true,
        required: true,
      },
    ],
    operations: { list: true, get: true, create: false, update: false, delete: false },
  };
}

function keyField(def: ResourceDef) {
  const field = def.fields[0];
  if (field === undefined) throw new Error("No key field.");
  return field;
}

describe("key facts", () => {
  it("should_show_a_readable_slug_key_whole_in_monospace_without_a_hash", async () => {
    const def = products();

    const screen = await renderWithProviders(
      <div style={{ width: 360 }}>
        <FactValue def={def} field={keyField(def)} record={{ slug: SLUG, name: "Sideboard" }} />
      </div>,
    );

    const key = screen.getByText(SLUG, { exact: true });
    await expect.element(key).toBeVisible();
    expect(getComputedStyle(key.element()).fontFamily).toMatch(/mono/i);
    expect(key.element().scrollWidth).toBeLessThanOrEqual(key.element().clientWidth);
    expect(document.body.textContent).not.toContain(`#${SLUG}`);
  });

  it("should_shorten_an_opaque_key_to_its_ends", async () => {
    const def = products();

    const screen = await renderWithProviders(
      <FactValue def={def} field={keyField(def)} record={{ slug: UUID, name: "Sideboard" }} />,
    );

    await expect.element(screen.getByText("#1000…2417")).toBeVisible();
  });

  it("should_cut_a_long_readable_key_only_when_its_column_is_too_narrow", async () => {
    const def = products();

    const screen = await renderWithProviders(
      <div style={{ width: 80 }}>
        <FactValue def={def} field={keyField(def)} record={{ slug: SLUG, name: "Sideboard" }} />
      </div>,
    );

    const key = screen.getByText(SLUG, { exact: true });
    await expect.element(key).toBeInTheDocument();
    expect(key.element().scrollWidth).toBeGreaterThan(key.element().clientWidth);
    await expect.element(key).toHaveAttribute("title", SLUG);
  });
});
