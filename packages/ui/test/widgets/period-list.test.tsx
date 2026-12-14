import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { teamflowAdmin } from "../msw/teamflow";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ORG = "10000000-0000-4000-8000-000000000005";

function month(day: string, tasks: number) {
  return {
    organization_id: ORG,
    month: day,
    tasks_created: tasks,
    comments_created: 1,
    transitions: 2,
  };
}

afterEach(() => cleanup());

describe("period keyed list", () => {
  it("should_lead_with_the_period_and_count_periods_in_the_footer", async () => {
    await renderShell("/monthly_usage?view=table", {
      admin: teamflowAdmin({
        monthly_usage: [month("2026-11-01", 6), month("2026-10-01", 4)],
      }),
    });

    await expect
      .poll(() => document.querySelector('[data-slot="table-footer"]')?.textContent)
      .toContain("2 months");
    const headers = [...document.querySelectorAll('[role="grid"] thead th')].map(
      (header) => header.textContent?.trim() ?? "",
    );
    expect(headers.find((header) => header !== "")).toBe("Month");
    await expect
      .poll(() => document.querySelector('tr[data-slot="row"] time')?.textContent)
      .toBe("November 2026");
  });
});
