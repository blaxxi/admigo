import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { Cell } from "../../../src/entities/resource";
import { createTestAdmin, order } from "../../factories";
import { renderWithProviders } from "../../render";

const BASE = { nullable: true, readOnly: true, required: false } as const;
const UNKNOWN_YEAR = 9999;
const NOT_KNOWN = "n/a";

function yearsField(overrides: Partial<FieldDef> = {}): FieldDef {
  return {
    ...BASE,
    name: "years",
    label: "Years",
    type: "list",
    items: { ...BASE, name: "year", label: "Year", type: "integer" },
    format: "ranges",
    ...overrides,
  };
}

async function shown(field: FieldDef, value: unknown): Promise<string> {
  const admin = createTestAdmin();
  const def = admin.resource("orders").def;
  const screen = await renderWithProviders(
    <span data-testid="cell">
      <Cell def={def} field={field} record={{ ...order(1), [field.name]: value }} />
    </span>,
    { admin },
  );
  await expect.element(screen.getByTestId("cell")).toBeInTheDocument();
  return screen.getByTestId("cell").element().textContent;
}

describe("number ranges", () => {
  it("should_collapse_consecutive_years_into_runs_when_the_format_is_ranges", async () => {
    expect(await shown(yearsField(), [2011, 2012, 2013, 2016])).toBe("2011–2013, 2016");
  });

  it("should_sort_and_drop_repeats_before_collapsing", async () => {
    expect(await shown(yearsField(), [2016, 2012, 2011, 2013, 2012])).toBe("2011–2013, 2016");
  });

  it("should_write_two_neighbors_as_a_run", async () => {
    expect(await shown(yearsField(), [2020, 2021, 2024, 2025, 2026])).toBe("2020–2021, 2024–2026");
  });

  it("should_write_one_number_alone", async () => {
    expect(await shown(yearsField(), [2016])).toBe("2016");
  });

  it("should_read_an_empty_value_as_its_empty_text_inside_the_ranges", async () => {
    const field = yearsField({ emptyValues: [UNKNOWN_YEAR], emptyText: NOT_KNOWN });

    expect(await shown(field, [2016, UNKNOWN_YEAR, 2015])).toBe("2015–2016, n/a");
  });

  it("should_read_only_empty_values_as_the_empty_text", async () => {
    const field = yearsField({ emptyValues: [UNKNOWN_YEAR], emptyText: NOT_KNOWN });

    expect(await shown(field, [UNKNOWN_YEAR])).toBe(NOT_KNOWN);
  });

  it("should_leave_out_empty_values_without_an_empty_text", async () => {
    expect(await shown(yearsField({ emptyValues: [UNKNOWN_YEAR] }), [2016, UNKNOWN_YEAR])).toBe(
      "2016",
    );
  });

  it("should_read_a_single_empty_value_as_the_empty_text", async () => {
    const field: FieldDef = {
      ...BASE,
      name: "model_year",
      label: "Model year",
      type: "integer",
      format: "year",
      emptyValues: [UNKNOWN_YEAR],
      emptyText: NOT_KNOWN,
    };

    expect(await shown(field, UNKNOWN_YEAR)).toBe(NOT_KNOWN);
  });
});
