import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { Dashboard, DashboardRow, Text } from "../../src";
import en from "../../src/shared/i18n/locales/en/admigo";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const HEALTHY = "Orders are flowing.";

afterEach(() => cleanup());

function Broken(): ReactElement {
  throw new Error("widget failed");
}

describe("widget error containment", () => {
  it("should_keep_the_other_widgets_when_one_widget_throws", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await renderWithProviders(
        <Dashboard title="Overview">
          <DashboardRow title="Health">
            <Broken />
            <Text>{HEALTHY}</Text>
          </DashboardRow>
        </Dashboard>,
      );

      await expect.element(page.getByText(HEALTHY)).toBeVisible();
      await expect
        .element(page.getByRole("alert").getByText(en.states.generic.title))
        .toBeVisible();
    } finally {
      quiet.mockRestore();
    }
  });
});
