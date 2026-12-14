import { useState } from "react";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { SegmentThumb } from "@/shared/ui/data";
import "../../../src/app/styles/styles.css";
import { thumbCovers } from "../../thumb";

const ITEMS = ["Day", "Week", "Month"] as const;

function Track({ border }: { readonly border: number }) {
  const [current, setCurrent] = useState<string>(ITEMS[0]);
  return (
    <div
      role="group"
      aria-label="Range"
      className="relative flex gap-1 p-1"
      style={{ border: `${border}px solid currentColor` }}
    >
      <SegmentThumb className="bg-fill" />
      {ITEMS.map((item) => (
        <button
          key={item}
          type="button"
          aria-pressed={item === current}
          onClick={() => setCurrent(item)}
          className="relative h-6 px-3"
        >
          {item}
        </button>
      ))}
    </div>
  );
}

describe("segment thumb", () => {
  it.each([0, 3])(
    "should_sit_under_the_pressed_segment_when_the_track_border_is_%ipx",
    async (border) => {
      const screen = await render(<Track border={border} />);

      await expect
        .poll(() => thumbCovers(screen.getByRole("button", { name: "Day" }).element()))
        .toBe(true);
    },
  );

  it("should_slide_to_the_segment_that_is_pressed_next", async () => {
    const screen = await render(<Track border={1} />);
    const month = screen.getByRole("button", { name: "Month" });

    await month.click();

    await expect.poll(() => thumbCovers(month.element())).toBe(true);
  });

  it("should_hide_when_no_segment_is_pressed", async () => {
    const screen = await render(
      <div className="relative flex">
        <SegmentThumb />
        <button type="button" aria-pressed={false}>
          Only
        </button>
      </div>,
    );

    expect(
      screen.container.querySelector('[data-slot="segment-thumb"]')?.hasAttribute("hidden"),
    ).toBe(true);
  });
});
