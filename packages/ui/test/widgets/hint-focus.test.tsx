import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { Button, Hint, Status } from "../../src";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const EXPLAINED = "Runs the import again from the first row.";

afterEach(() => cleanup());

describe("hint tab stops", () => {
  it("should_leave_one_tab_stop_when_a_hint_wraps_a_button", async () => {
    await renderWithProviders(
      <div>
        <Hint content={EXPLAINED}>
          <Button>Retry</Button>
        </Hint>
        <button type="button">After</button>
      </div>,
    );
    await expect.element(page.getByRole("button", { name: "Retry" })).toBeVisible();

    await userEvent.tab();
    await expect.element(page.getByRole("button", { name: "Retry" })).toHaveFocus();
    await expect.element(page.getByText(EXPLAINED)).toBeVisible();
    await userEvent.tab();

    await expect.element(page.getByRole("button", { name: "After" })).toHaveFocus();
  });

  it("should_make_a_plain_value_reachable_when_a_hint_wraps_it", async () => {
    await renderWithProviders(
      <Hint content={EXPLAINED}>
        <Status label="Probable" tone="warning" />
      </Hint>,
    );
    await expect.element(page.getByText("Probable")).toBeVisible();

    await userEvent.tab();

    await expect.element(page.getByText(EXPLAINED)).toBeVisible();
  });
});
