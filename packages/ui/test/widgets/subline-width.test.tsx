import type { FieldDef } from "@admigo/core";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { useAdmin } from "../../src/shared/api";
import { useFormat, useLabel } from "../../src/shared/i18n";
import type { Row } from "../../src/widgets/resource-table/model/columns";
import { measureIdeal, tableFonts } from "../../src/widgets/resource-table/model/measure";
import type { Measured } from "../../src/widgets/resource-table/model/measure";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const BASE = {
  name: "note",
  type: "string",
  label: "Note",
  nullable: true,
  readOnly: true,
  required: false,
} as const;
const ROW = {
  note: "Ann",
  email: "ann.featherstonehaugh@example.test",
  closes_at: "1970-01-01T03:00:00.000Z",
};

function Probe({
  field,
  onMeasured,
}: {
  readonly field: FieldDef;
  readonly onMeasured: (measured: Measured) => void;
}): ReactElement | null {
  const admin = useAdmin();
  const format = useFormat();
  const label = useLabel();
  const { family, mono } = tableFonts();
  onMeasured(
    measureIdeal(
      { id: field.name, field, kind: "text", sortable: false, read: (row: Row) => row[field.name] },
      "Note",
      [ROW],
      {
        def: admin.resource("products").def,
        related: () => undefined,
        cached: () => undefined,
        ancestors: () => [],
        format,
        label,
        family,
        now: new Date(0),
        fonts: 0,
        locale: "en",
      },
      mono,
    ),
  );
  return null;
}

async function measured(field: FieldDef): Promise<Measured> {
  let result: Measured | undefined;
  await renderWithProviders(<Probe field={field} onMeasured={(value) => (result = value)} />);
  await expect.poll(() => result).toBeDefined();
  if (result === undefined) throw new Error("Nothing measured.");
  return result;
}

describe("stacked secondary measure", () => {
  it("should_make_room_for_a_secondary_line_that_is_longer_than_the_value", async () => {
    const plain = await measured(BASE);
    const stacked = await measured({ ...BASE, secondary: "{email}", secondaryLayout: "below" });

    expect(stacked.content).toBeGreaterThan(plain.content * 2);
  });

  it("should_add_a_leading_secondary_to_the_width_of_its_value", async () => {
    const plain = await measured(BASE);
    const led = await measured({ ...BASE, secondary: "{email}", secondaryLayout: "before" });

    expect(led.content).toBeGreaterThan(plain.content * 2);
  });

  it("should_measure_a_relative_secondary_line_by_its_relative_text", async () => {
    const raw = await measured({ ...BASE, secondary: "{closes_at}", secondaryLayout: "below" });
    const relative = await measured({
      ...BASE,
      secondary: "{closes_at|relative}",
      secondaryLayout: "below",
    });

    expect(relative.content).toBeLessThan(raw.content);
  });
});

describe("inline secondary measure", () => {
  const RELATIVE_TEXT_LEAST = 40;

  it("should_make_room_for_a_relative_secondary_beside_the_value", async () => {
    const plain = await measured(BASE);
    const inline = await measured({ ...BASE, secondary: "{closes_at|relative}" });

    expect(inline.content).toBeGreaterThan(plain.content + RELATIVE_TEXT_LEAST);
  });
});
