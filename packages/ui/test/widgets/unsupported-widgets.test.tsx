import { AdminError } from "@admigo/core";
import type { Admin, AdminResource } from "@admigo/core";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { Breakdown, Chart, Funnel, Leaderboard, Metric, RecordList } from "../../src";
import { createTestAdmin, customer, order, withResources } from "../factories";
import { LUMEN_BASE_URL } from "../msw/lumen";
import { renderWithProviders } from "../render";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const UNSUPPORTED = "Not available from this data source";
const FIRST_PAGE = 50;
const PENDING_ROWS = 80;

afterEach(() => cleanup());

function strip(resource: AdminResource): AdminResource {
  return {
    ...resource,
    capabilities: () => ({ ...resource.capabilities(), aggregate: "none" }),
    aggregate: () =>
      Promise.reject(new AdminError("unsupported", "No aggregates", { delivery: "notSent" })),
  };
}

function withoutAggregates(admin: Admin): Admin {
  return withResources(admin, strip);
}

describe("Insight widgets on a data source without aggregates", () => {
  it.each([
    ["Breakdown", <Breakdown key="b" resource="orders" field="status" label="Orders by status" />],
    ["Funnel", <Funnel key="f" resource="orders" field="status" label="Order flow" />],
    [
      "Leaderboard",
      <Leaderboard key="l" resource="orders" by="customer_id" label="Top customers" />,
    ],
    ["Metric", <Metric key="m" resource="orders" label="Orders" />],
    ["Chart", <Chart key="c" resource="orders" label="Orders per day" />],
  ])("should_say_a_%s_is_not_available_instead_of_vanishing", async (_, widget) => {
    await renderWithProviders(widget, { admin: withoutAggregates(createTestAdmin()) });

    await expect.element(page.getByText(UNSUPPORTED)).toBeVisible();
  });

  it("should_leave_unanswerable_widgets_out_of_the_generated_home", async () => {
    const shell = await renderShell("/", { admin: withoutAggregates(createTestAdmin()) });

    await expect.element(shell.screen.getByRole("heading", { level: 1 })).toBeVisible();
    expect(document.body.textContent).not.toContain(UNSUPPORTED);
  });
});

describe("RecordList filters", () => {
  it("should_send_its_filters_to_the_server_instead_of_filtering_the_first_page", async () => {
    const seen: URL[] = [];
    const pending = Array.from({ length: PENDING_ROWS }, (_, index) =>
      order(index + 1, { status: "pending", customer: customer(1), customer_id: 1 }),
    );
    const admin = createTestAdmin([
      http.get(`${LUMEN_BASE_URL}/orders`, ({ request }) => {
        const url = new URL(request.url);
        seen.push(url);
        return HttpResponse.json({ data: pending.slice(0, 6), meta: { total: PENDING_ROWS } });
      }),
    ]);

    await renderWithProviders(
      <RecordList
        resource="orders"
        filters={[{ field: "status", op: "eq", value: "pending" }]}
        label="Waiting for approval"
        limit={6}
      />,
      { admin },
    );

    await expect
      .poll(() => document.querySelectorAll('[data-slot="record-list-table"] tbody tr').length)
      .toBe(6);
    const sent = seen.at(-1);
    expect(sent?.searchParams.get("filter[status]")).toBe("pending");
    expect(Number(sent?.searchParams.get("per_page"))).toBeLessThan(FIRST_PAGE);
  });
});
