import { describe, expect, it } from "vitest";
import { spacedTicks } from "../../../src/shared/ui/bklit/charts/x-axis";

const STEP_PX = 40;
const LABEL = "12:00 PM";

describe("x axis ticks", () => {
  it("should_drop_ticks_whose_labels_would_touch_on_a_narrow_plot", () => {
    const ticks = Array.from({ length: 8 }, (_, index) => ({
      date: new Date(index),
      x: index * STEP_PX,
      label: LABEL,
    }));

    const kept = spacedTicks(ticks);

    expect(kept.length).toBeLessThan(ticks.length);
    kept.slice(1).forEach((tick, index) => {
      expect(tick.x - (kept[index]?.x ?? 0)).toBeGreaterThan(LABEL.length * 6);
    });
  });

  it("should_keep_every_tick_when_there_is_room", () => {
    const ticks = Array.from({ length: 4 }, (_, index) => ({
      date: new Date(index),
      x: index * 200,
      label: LABEL,
    }));

    expect(spacedTicks(ticks)).toHaveLength(4);
  });
});
