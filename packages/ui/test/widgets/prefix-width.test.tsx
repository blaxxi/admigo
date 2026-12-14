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
  name: "id",
  type: "integer",
  label: "ID",
  nullable: true,
  readOnly: true,
  required: false,
} as const;
const ROW = { id: 48213 };

function Probe({
  field,
  kind,
  onMeasured,
}: {
  readonly field: FieldDef;
  readonly kind: "id" | "code";
  readonly onMeasured: (measured: Measured) => void;
}): ReactElement | null {
  const admin = useAdmin();
  const format = useFormat();
  const label = useLabel();
  const { family, mono } = tableFonts();
  onMeasured(
    measureIdeal(
      { id: field.name, field, kind, sortable: false, read: (row: Row) => row[field.name] },
      "ID",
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

async function measured(field: FieldDef, kind: "id" | "code"): Promise<Measured> {
  let result: Measured | undefined;
  await renderWithProviders(
    <Probe field={field} kind={kind} onMeasured={(value) => (result = value)} />,
  );
  await expect.poll(() => result).toBeDefined();
  if (result === undefined) throw new Error("Nothing measured.");
  return result;
}

describe("prefixed identifier measure", () => {
  it.each(["id", "code"] as const)(
    "should_make_room_for_the_prefix_of_a_%s_column",
    async (kind) => {
      const plain = await measured(BASE, kind);
      const prefixed = await measured({ ...BASE, prefix: "Ticket no. " }, kind);

      expect(prefixed.content).toBeGreaterThan(plain.content);
    },
  );
});
