import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { Metric, useFormat } from "../../src";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const SECONDS_MS = 5200;

afterEach(() => cleanup());

describe("Metric copy", () => {
  it("should_show_an_icon_tile_and_a_visible_link_label", async () => {
    await renderWithProviders(
      <Metric
        label="Waiting"
        value={12}
        href="/questions?state=waiting"
        linkLabel="Open queue"
        icon={<svg data-testid="queue-icon" viewBox="0 0 16 16" />}
      />,
    );

    const tile = document.querySelector("[data-slot=metric-icon]");
    expect(tile?.querySelector("[data-testid=queue-icon]")).not.toBeNull();
    await expect.element(page.getByText("Open queue")).toBeVisible();
    await expect
      .element(page.getByRole("link"))
      .toHaveAttribute("href", "/questions?state=waiting");
  });

  it("should_word_the_change_in_whole_percent_with_its_own_versus_copy", async () => {
    await renderWithProviders(
      <Metric
        label="Answered"
        value={50}
        previous={40}
        delta={{ mode: "percent", digits: 0 }}
        versusLabel="vs {value} before"
      />,
    );

    await expect.element(page.getByText("+25%")).toBeVisible();
    await expect.element(page.getByText("vs 40 before")).toBeVisible();
  });

  it("should_count_up_from_zero_instead_of_saying_new", async () => {
    await renderWithProviders(
      <div>
        <Metric label="Failed" value={3} previous={0} delta={{ fromZero: "absolute" }} />
        <Metric label="Retried" value={2} previous={0} delta={{ fromZero: "hide" }} />
      </div>,
    );

    await expect.element(page.getByText("+3")).toBeVisible();
    expect(document.querySelectorAll("[data-slot=delta]").length).toBe(1);
    expect(page.getByText("New").query()).toBeNull();
  });

  it("should_write_a_precise_duration_through_the_app_format", async () => {
    function Took() {
      const format = useFormat();
      return (
        <Metric
          label="Median answer"
          value={SECONDS_MS}
          format={(ms) => format.duration(ms, { style: "precise" })}
        />
      );
    }
    await renderWithProviders(<Took />);

    await expect.element(page.getByText(/5\.2\s?s/u)).toBeVisible();
  });
});
