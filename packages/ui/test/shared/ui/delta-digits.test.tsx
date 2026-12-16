import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "vitest-browser-react";
import { Delta } from "@/shared/ui/blocks";
import type { DeltaMode } from "@/shared/ui/blocks";
import { LocaleProvider } from "@/shared/i18n";
import "../../../src/app/styles/styles.css";

const BASE = 1000;

async function shown(value: number, mode: DeltaMode = "percent"): Promise<string> {
  const screen = await render(
    <LocaleProvider>
      <span data-testid="shown">
        <Delta value={value} previous={mode === "percent" ? BASE : 0.5} mode={mode} />
      </span>
    </LocaleProvider>,
  );
  await expect.element(screen.getByTestId("shown")).toBeVisible();
  return screen.getByTestId("shown").element().textContent;
}

afterEach(() => {
  cleanup();
});

describe("delta digits", () => {
  it.each([
    [1034, "+3.4%"],
    [1020, "+2.0%"],
    [1120, "+12%"],
    [1124, "+12%"],
    [1099.6, "+10%"],
    [833, "−17%"],
    [0, "−100%"],
    [995, "−0.5%"],
    [1000, "0.0%"],
  ])("should_write_%d_against_1000_as_%s", async (value, text) => {
    expect(await shown(value)).toBe(text);
  });

  it.each([
    [0.52, "+2.0 pp"],
    [0.62, "+12 pp"],
    [0.375, "−13 pp"],
  ])("should_write_a_share_of_%d_against_a_half_as_%s", async (value, text) => {
    expect(await shown(value, "points")).toBe(text);
  });

  it("should_keep_figures_in_tabular_digits_so_tiles_align", async () => {
    await shown(1120);

    const delta = document.querySelector<HTMLElement>('[data-slot="delta"]');
    expect(delta === null ? "" : getComputedStyle(delta).fontVariantNumeric).toContain(
      "tabular-nums",
    );
  });
});
