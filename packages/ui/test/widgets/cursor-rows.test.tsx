import { createQuery } from "@admigo/core";
import type { AdminResource } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { useRows } from "../../src/widgets/resource-table/model/use-rows";
import { createTestAdmin } from "../factories";
import { renderWithProviders } from "../render";

const RESOURCE = "products";
const ROUTES = 8;

function cursorResource(total: number | undefined): AdminResource {
  const base = createTestAdmin().resource(RESOURCE);
  return {
    ...base,
    capabilities: () => ({ ...base.capabilities(), cursor: true }),
    list: async () => ({
      items: Array.from({ length: ROUTES }, (_, index) => ({ id: index + 1 })),
      ...(total === undefined ? {} : { total }),
    }),
  };
}

function Count({ resource }: { readonly resource: AdminResource }) {
  const rows = useRows(resource, createQuery({ page: { kind: "cursor", first: 50 } }));
  return <output>{rows.loading ? "loading" : String(rows.total)}</output>;
}

async function totalOf(resource: AdminResource) {
  const screen = await renderWithProviders(<Count resource={resource} />);
  await expect.element(screen.getByRole("status")).not.toHaveTextContent("loading");
  return screen.getByRole("status").element().textContent;
}

describe("cursor rows", () => {
  it("should_report_the_total_a_cursor_page_carries", async () => {
    expect(await totalOf(cursorResource(ROUTES * 3))).toBe(String(ROUTES * 3));
  });

  it("should_count_the_loaded_rows_when_the_last_page_is_in", async () => {
    expect(await totalOf(cursorResource(undefined))).toBe(String(ROUTES));
  });
});
