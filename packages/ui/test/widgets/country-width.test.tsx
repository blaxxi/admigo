import type { ReactElement } from "react";
import type { FieldDisplay } from "../../src/shared/config";
import { describe, expect, it } from "vitest";
import { useAdmin } from "../../src/shared/api";
import { useFormat, useLabel } from "../../src/shared/i18n";
import type { Row } from "../../src/widgets/resource-table/model/columns";
import { measureIdeal, tableFonts } from "../../src/widgets/resource-table/model/measure";
import type { Measured } from "../../src/widgets/resource-table/model/measure";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const NAME_WITH_FLAG_PX = 150;
const FIELD = {
  name: "origin",
  type: "string",
  label: "Origin",
  format: "country",
  nullable: true,
  readOnly: true,
  required: false,
} as const;

function Probe({
  rows,
  onMeasured,
  locale = "en",
  display,
}: {
  readonly rows: readonly Row[];
  readonly onMeasured: (measured: Measured) => void;
  readonly locale?: string;
  readonly display?: FieldDisplay;
}): ReactElement | null {
  const admin = useAdmin();
  const format = useFormat();
  const label = useLabel();
  const def = admin.resource("products").def;
  const { family, mono } = tableFonts();
  onMeasured(
    measureIdeal(
      {
        id: FIELD.name,
        field: FIELD,
        kind: "text",
        sortable: false,
        read: (row: Row) => row[FIELD.name],
      },
      "Origin",
      rows,
      {
        def,
        related: () => undefined,
        cached: () => undefined,
        ancestors: () => [],
        format,
        label,
        family,
        now: new Date(0),
        fonts: 0,
        locale,
        ...(display === undefined ? {} : { display: { [FIELD.name]: display } }),
      },
      mono,
    ),
  );
  return null;
}

async function measured(
  rows: readonly Row[],
  locale?: string,
  display?: FieldDisplay,
): Promise<Measured> {
  let result: Measured | undefined;
  await renderWithProviders(
    <Probe
      rows={rows}
      locale={locale}
      {...(display === undefined ? {} : { display })}
      onMeasured={(value) => (result = value)}
    />,
  );
  await expect.poll(() => result).toBeDefined();
  if (result === undefined) throw new Error("Nothing measured.");
  return result;
}

describe("country column measure", () => {
  it("should_measure_the_country_name_it_shows_not_its_code", async () => {
    const code = await measured([{ origin: "AE" }]);

    expect(code.content).toBeGreaterThanOrEqual(NAME_WITH_FLAG_PX);
  });

  it("should_measure_a_country_when_the_table_has_no_content_locale", async () => {
    const code = await measured([{ origin: "AE" }], "");

    expect(code.content).toBeGreaterThanOrEqual(NAME_WITH_FLAG_PX);
  });

  it("should_measure_the_code_when_the_country_kind_is_off", async () => {
    const code = await measured([{ origin: "AE" }], "en", { kind: false });

    expect(code.content).toBeLessThan(NAME_WITH_FLAG_PX);
  });
});
