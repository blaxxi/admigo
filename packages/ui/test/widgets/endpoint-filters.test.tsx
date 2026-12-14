import { useState } from "react";
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { EndpointFilters } from "../../src";
import { createTestAdmin } from "../factories";
import { emptyLists, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

function Statistics() {
  const [value, setValue] = useState<Readonly<Record<string, unknown>>>({ metric: "count" });
  return (
    <>
      <EndpointFilters
        operation="orders.aggregate"
        only={["metric", "groupBy"]}
        label="Statistics filters"
        value={value}
        onValueChange={setValue}
      />
      <output data-testid="value">{JSON.stringify(value)}</output>
    </>
  );
}

function shown(): unknown {
  return JSON.parse(document.querySelector('[data-testid="value"]')?.textContent ?? "{}");
}

describe("EndpointFilters", () => {
  it("should_edit_the_operation_params_in_one_row_and_drop_hidden_ones", async () => {
    const admin = createTestAdmin([...emptyLists()], {
      operations: {
        "orders.aggregate": {
          fields: {
            metric: { label: "Measure", enumLabels: { count: "Orders", "sum:total": "Revenue" } },
            groupBy: {
              label: "Group",
              visibleWhen: { field: "metric", op: "eq", value: "count" },
            },
          },
        },
      },
    });
    await renderShell("/stats", { admin, pages: [{ path: "/stats", element: <Statistics /> }] });

    const bar = page.getByRole("group", { name: "Statistics filters" });
    await expect.element(bar.getByText("Measure")).toBeVisible();
    await expect.element(bar.getByText("Group")).toBeVisible();
    await bar.getByRole("combobox", { name: "Group" }).click();
    await page.getByRole("option", { name: "status", exact: true }).click();
    await expect.poll(shown).toEqual({ metric: "count", groupBy: "status" });

    await bar.getByRole("button", { name: "Revenue" }).click();
    await expect.poll(shown).toEqual({ metric: "sum:total" });
    expect(bar.getByText("Group").query()).toBeNull();
  });

  it("should_choose_an_enum_param_in_a_select_when_its_control_says_so", async () => {
    const admin = createTestAdmin([...emptyLists()], {
      operations: {
        "orders.aggregate": {
          fields: {
            metric: {
              label: "Measure",
              control: "select",
              enumLabels: { count: "Orders", "sum:total": "Revenue" },
            },
          },
        },
      },
    });
    await renderShell("/stats", { admin, pages: [{ path: "/stats", element: <Statistics /> }] });

    const bar = page.getByRole("group", { name: "Statistics filters" });
    await bar.getByRole("combobox", { name: "Measure" }).click();
    await page.getByRole("option", { name: "Revenue" }).click();

    await expect.poll(shown).toEqual({ metric: "sum:total" });
  });

  it("should_keep_a_select_control_on_an_enum_param_with_its_own_values", async () => {
    const admin = createTestAdmin([...emptyLists()], {
      operations: {
        "orders.aggregate": {
          fields: {
            metric: {
              label: "Measure",
              control: "select",
              enumValues: ["count", "sum:total", "avg:total"],
              enumLabels: { count: "Orders", "sum:total": "Revenue", "avg:total": "Average" },
            },
          },
        },
      },
    });
    await renderShell("/stats", { admin, pages: [{ path: "/stats", element: <Statistics /> }] });

    const bar = page.getByRole("group", { name: "Statistics filters" });
    await bar.getByRole("combobox", { name: "Measure" }).click();
    await page.getByRole("option", { name: "Average" }).click();

    await expect.poll(shown).toEqual({ metric: "avg:total" });
  });
});
