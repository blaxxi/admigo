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

const ITEM = {
  name: "kind",
  type: "string",
  label: "Kind",
  nullable: false,
  readOnly: true,
  required: false,
} as const;
const FIELD: FieldDef = { ...ITEM, name: "kinds", type: "list", label: "Kinds", items: ITEM };
const ROW = { kinds: ["Account updates", "Upcoming invoices", "After sale"] };

function Probe({
  joined,
  onMeasured,
}: {
  readonly joined: boolean;
  readonly onMeasured: (measured: Measured) => void;
}): ReactElement | null {
  const admin = useAdmin();
  const format = useFormat();
  const label = useLabel();
  const { family, mono } = tableFonts();
  onMeasured(
    measureIdeal(
      {
        id: FIELD.name,
        field: FIELD,
        kind: "list",
        sortable: false,
        read: (row: Row) => row.kinds,
      },
      "Kinds",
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
        ...(joined ? { display: { [FIELD.name]: { as: "text" } } } : {}),
      },
      mono,
    ),
  );
  return null;
}

async function measured(joined: boolean): Promise<Measured> {
  let result: Measured | undefined;
  await renderWithProviders(<Probe joined={joined} onMeasured={(value) => (result = value)} />);
  await expect.poll(() => result).toBeDefined();
  if (result === undefined) throw new Error("Nothing measured.");
  return result;
}

function textWidth(text: string): number {
  const probe = document.createElement("span");
  probe.className = "text-sm";
  probe.style.whiteSpace = "nowrap";
  probe.textContent = text;
  document.body.append(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  return width;
}

describe("lists shown as one line of text", () => {
  it("should_measure_the_whole_joined_line", async () => {
    const plain = await measured(false);
    const joined = await measured(true);

    expect(joined.content).toBeGreaterThan(plain.content);
    expect(joined.content).toBeGreaterThanOrEqual(textWidth(ROW.kinds.join(" · ")));
  });
});
