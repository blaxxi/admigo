import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { Dashboard, DashboardRow, Metric } from "../../src";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const SENTENCE = "Sales on both sites by the day the payment went through.";

afterEach(() => cleanup());

describe("Dashboard description", () => {
  it.each([
    [1440, 900],
    [390, 844],
  ] as const)("should_read_the_description_under_the_title_at_%i", async (width, height) => {
    await page.viewport(width, height);
    await renderWithProviders(
      <Dashboard title="Dashboard" description={SENTENCE}>
        <DashboardRow>
          <Metric label="Revenue" value={10} />
        </DashboardRow>
      </Dashboard>,
    );

    const description = page.getByText(SENTENCE);
    await expect.element(description).toBeVisible();
    const node = document.querySelector<HTMLElement>('[data-slot="dashboard-description"]');
    const title = page.getByRole("heading", { name: "Dashboard", level: 1 }).element();
    expect(node?.textContent).toBe(SENTENCE);
    expect(node?.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      title.getBoundingClientRect().bottom,
    );
    expect(node?.getBoundingClientRect().right).toBeLessThanOrEqual(width);
  });
});
