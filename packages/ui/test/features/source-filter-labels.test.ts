import { QueryClient } from "@tanstack/react-query";
import type { ConfigOverrides } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { withSourceOptions } from "../../src/features/filter-list/ui/source-filter";
import type { FilterField } from "../../src/shared/ui/reui";
import { createTestAdmin, customer } from "../factories";
import { lumen } from "../msw/lumen";

const PICKER = {
  labelWhen: [{ when: { field: "id", op: "eq" as const, value: 4 }, suffix: " (default)" }],
};

async function filterLabels(customerId: ConfigOverrides["resources"]) {
  const admin = createTestAdmin(
    [
      lumen.list("customers", [
        customer(4, { name: "Ada Park" }),
        customer(5, { name: "Ben Ray" }),
      ]),
    ],
    { resources: customerId },
  );
  const def = admin.resource("orders").def;
  const field: FilterField = { id: "customer_id", label: "Customer", type: "select" };
  const [filter] = withSourceOptions(admin, new QueryClient(), def, [field], []);
  const loaded = (await filter?.loadOptions?.("", { signal: new AbortController().signal })) ?? [];
  const options = Array.isArray(loaded) ? loaded : loaded.items;
  return options.map((option) => option.label);
}

const SOURCE = { kind: "resource" as const, resource: "customers", labelField: "name" };

describe("source options in list filters", () => {
  it("should_leave_the_form_picker_suffix_out_of_filter_options", async () => {
    const labels = await filterLabels({
      orders: { fields: { customer_id: { options: SOURCE, picker: PICKER } } },
    });

    expect(labels).toEqual(["Ada Park", "Ben Ray"]);
  });

  it("should_word_filter_options_by_the_filter_surface_picker", async () => {
    const labels = await filterLabels({
      orders: {
        fields: { customer_id: { options: SOURCE, surfaces: { filter: { picker: PICKER } } } },
      },
    });

    expect(labels).toEqual(["Ada Park (default)", "Ben Ray"]);
  });
});
