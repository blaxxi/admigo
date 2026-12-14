import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { Metric } from "../../src";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const CAPTION = "Nothing last month to compare with";

afterEach(() => cleanup());

async function show(node: React.ReactNode) {
  await page.viewport(1440, 900);
  await renderWithProviders(<div style={{ padding: 16, inlineSize: 320 }}>{node}</div>);
}

describe("a metric without a previous value", () => {
  it.each([
    ["zero", 0],
    ["null", null],
  ] as const)(
    "should_hide_the_percent_and_show_the_caption_when_the_previous_value_is_%s",
    async (_name, previous) => {
      await show(
        <Metric
          label="Revenue"
          value={1200}
          previous={previous}
          delta={{ mode: "percent", withoutPrevious: CAPTION }}
        />,
      );

      await expect.element(page.getByText(CAPTION)).toBeVisible();
      expect(document.querySelector('[data-slot="delta"]')).toBeNull();
    },
  );

  it("should_keep_the_percent_when_there_is_a_previous_value", async () => {
    await show(
      <Metric
        label="Revenue"
        value={1200}
        previous={1000}
        delta={{ mode: "percent", withoutPrevious: CAPTION }}
      />,
    );

    await expect
      .poll(() => document.querySelector('[data-slot="delta"]')?.textContent)
      .toBe("+20.0%");
    expect(page.getByText(CAPTION).query()).toBeNull();
  });
});
