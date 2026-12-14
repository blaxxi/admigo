import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { Dashboard, DashboardRow, Metric } from "../../src";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const PAGE = "/operations";
const DESCRIPTION = "Collection, processing and data quality at a glance.";
const ROW_DESCRIPTION = "Last 96 checks, one every 15 minutes.";
const TALL = { width: 1440, height: 700 } as const;

afterEach(() => cleanup());

function main(): HTMLElement {
  const element = document.querySelector<HTMLElement>('main[data-slot="sidebar-inset"]');
  if (element === null) throw new Error("No main.");
  return element;
}

function scroller(): HTMLElement {
  const element = document.querySelector<HTMLElement>('[data-slot="dashboard"]')?.parentElement;
  if (element === null || element === undefined) throw new Error("No scroller.");
  return element;
}

function Operations() {
  return (
    <Dashboard
      title="Operations overview"
      description={DESCRIPTION}
      actions={<button type="button">Refresh</button>}
    >
      <DashboardRow title="Signals" columns={1}>
        <div style={{ minBlockSize: 900 }}>
          <Metric label="Raw records waiting" value={118000} />
        </div>
      </DashboardRow>
      <DashboardRow
        id="processing"
        title="Processing over time"
        description={ROW_DESCRIPTION}
        actions={<a href="/review">Open review queue</a>}
        columns={1}
      >
        <Metric label="AI queue" value={390} />
      </DashboardRow>
      <DashboardRow title="Parcel catalog" columns={1}>
        <div style={{ minBlockSize: 900 }}>
          <Metric label="Current parcels" value={899} />
          <a href="#closing">Jump to closing</a>
        </div>
      </DashboardRow>
      <DashboardRow id="closing" title="Closing soon" columns={1}>
        <Metric label="Closing today" value={12} />
      </DashboardRow>
    </Dashboard>
  );
}

const pages = [
  {
    path: PAGE,
    element: (
      <div className="flex h-full shrink-0 flex-col">
        <Operations />
      </div>
    ),
    label: "Operations",
  },
] as const;

describe("Dashboard and row headers", () => {
  it("should_show_the_page_description_and_header_actions", async () => {
    const { screen } = await renderShell(PAGE, { pages, viewport: TALL });

    const heading = screen.getByRole("heading", { level: 1, name: "Operations overview" });
    await expect.element(heading).toBeVisible();
    await expect.element(screen.getByText(DESCRIPTION)).toBeVisible();
    const header = document.querySelector('[data-slot="dashboard-header"]');
    expect(header?.querySelector("button")?.textContent).toBe("Refresh");
  });

  it("should_give_a_row_an_anchor_a_description_and_actions", async () => {
    const { screen } = await renderShell(PAGE, { pages, viewport: TALL });

    const row = screen.getByRole("region", { name: "Processing over time" });
    await expect.element(row).toBeVisible();
    expect(row.element().id).toBe("processing");
    await expect.element(row).toHaveAccessibleDescription(ROW_DESCRIPTION);
    await expect.element(screen.getByRole("link", { name: "Open review queue" })).toBeVisible();
  });

  it("should_scroll_to_the_row_named_in_the_address_hash", async () => {
    await renderShell(`${PAGE}#processing`, { pages, viewport: TALL });

    await expect
      .poll(() => document.getElementById("processing")?.getBoundingClientRect().top ?? 0)
      .toBeLessThan(TALL.height / 2);
    const signals = [...document.querySelectorAll('[data-slot="dashboard-row"]')][0];
    expect(signals?.getBoundingClientRect().bottom ?? 0).toBeLessThan(TALL.height / 2);
  });

  it("should_scroll_the_content_not_the_clipped_main_to_a_row_near_the_end", async () => {
    await renderShell(`${PAGE}#closing`, { pages, viewport: TALL });

    await expect.poll(() => scroller().scrollTop).toBeGreaterThan(0);
    expect(main().scrollTop).toBe(0);
    const header = document.querySelector('[data-slot="dashboard-header"]');
    expect(scroller().getBoundingClientRect().top).toBeGreaterThanOrEqual(
      main().getBoundingClientRect().top,
    );
    expect(header).not.toBeNull();
  });

  it("should_keep_the_main_in_place_when_a_link_jumps_to_a_row", async () => {
    const { screen } = await renderShell(PAGE, { pages, viewport: TALL });

    await screen.getByRole("link", { name: "Jump to closing" }).click();

    await expect.poll(() => scroller().scrollTop).toBeGreaterThan(0);
    expect(main().scrollTop).toBe(0);
  });
});
