import type { Admin } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { Cell } from "../../../src/entities/resource";
import { swatchColor } from "../../../src/entities/resource/model/color";
import { createTestAdmin, product } from "../../factories";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const TAG = { id: 7, name: "Clearance", color: "cyan" };

function cell(
  admin: Admin,
  resource: string,
  name: string,
  record: Readonly<Record<string, unknown>>,
) {
  const def = admin.resource(resource).def;
  const field = def.fields.find((candidate) => candidate.name === name);
  if (field === undefined) throw new Error(`${resource} has no ${name} field`);
  return <Cell def={def} field={field} record={record} />;
}

function dotColors(): readonly string[] {
  return [...document.querySelectorAll<HTMLElement>('[data-slot="hue-dot"]')].map(
    (dot) => dot.style.background,
  );
}

function tagSwatch(): string {
  const color = swatchColor(TAG.color);
  if (color === undefined) throw new Error("The tag color has no swatch.");
  return color;
}

describe("record color", () => {
  it("should_draw_the_title_dot_in_the_color_field_of_the_record", async () => {
    const admin = createTestAdmin();

    const screen = await renderWithProviders(cell(admin, "tags", "name", TAG), { admin });

    await expect.element(screen.getByText(TAG.name)).toBeVisible();
    expect(dotColors()).toHaveLength(1);
    expect(dotColors()[0]).toBe(tagSwatch());
  });

  it("should_draw_a_linked_chip_dot_in_the_color_of_the_linked_record", async () => {
    const admin = createTestAdmin();

    const screen = await renderWithProviders(
      cell(admin, "products", "tags", product(1, { tags: [TAG] })),
      { admin },
    );

    await expect.element(screen.getByText(TAG.name)).toBeVisible();
    expect(dotColors()).toHaveLength(1);
    expect(dotColors()[0]).toBe(tagSwatch());
  });
});
