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

const NOW = new Date("2026-03-20T12:00:00Z");
const LAST_WEEK = "2026-03-12T09:30:00Z";
const HEADER = "Asked";

const LONG_PATTERN = "MMMM d yyyy, HH:mm:ss 'UTC'";

type Shown = Pick<FieldDef, "format" | "datePattern">;

function field(shown: Shown) {
  return {
    name: "asked_at",
    type: "datetime",
    label: HEADER,
    nullable: true,
    readOnly: true,
    required: false,
    ...shown,
  } as const;
}

function Probe({
  shown,
  rows,
  onMeasured,
}: {
  readonly shown: Shown;
  readonly rows: readonly Row[];
  readonly onMeasured: (measured: Measured, text: string) => void;
}): ReactElement | null {
  const admin = useAdmin();
  const format = useFormat();
  const label = useLabel();
  const def = admin.resource("products").def;
  const { family, mono } = tableFonts();
  const own = field(shown);
  onMeasured(
    measureIdeal(
      { id: own.name, field: own, kind: "datetime", sortable: false, read: (row) => row[own.name] },
      HEADER,
      rows,
      {
        def,
        related: () => undefined,
        cached: () => undefined,
        ancestors: () => [],
        format,
        label,
        family,
        now: NOW,
        fonts: 0,
        locale: "en",
      },
      mono,
    ),
    shown.format === "relative"
      ? format.relative(LAST_WEEK, NOW)
      : format.listDateTime(LAST_WEEK, NOW),
  );
  return null;
}

async function measured(shown: Shown = {}): Promise<{ measured: Measured; text: string }> {
  let result: { measured: Measured; text: string } | undefined;
  await renderWithProviders(
    <Probe
      shown={shown}
      rows={[{ asked_at: LAST_WEEK }]}
      onMeasured={(value, text) => (result = { measured: value, text })}
    />,
  );
  await expect.poll(() => result).toBeDefined();
  if (result === undefined) throw new Error("Nothing measured.");
  return result;
}

describe("date column measure", () => {
  it("should_measure_the_relative_text_when_the_field_shows_relative_time", async () => {
    const absolute = await measured();
    const relative = await measured({ format: "relative" });

    expect(relative.text.length).toBeLessThan(absolute.text.length);
    expect(relative.measured.content).toBeLessThan(absolute.measured.content);
  });

  it("should_measure_the_patterned_text_when_the_field_has_a_date_pattern", async () => {
    const standard = await measured();
    const patterned = await measured({ datePattern: LONG_PATTERN });

    expect(patterned.measured.content).toBeGreaterThan(standard.measured.content);
  });
});
