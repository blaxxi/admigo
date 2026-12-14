import { describe, expect, it } from "vitest";
import { peekPlacement } from "../../src/pages/resource-list/model/use-dock";

const FACET = 240;

describe("peek placement", () => {
  it("should_dock_the_preview_when_the_list_keeps_640px", () => {
    expect(peekPlacement(1200, 0)).toBe("dock");
  });

  it("should_lay_the_preview_over_the_list_when_the_list_would_drop_below_640px", () => {
    expect(peekPlacement(1100, 0)).toBe("overlay");
  });

  it("should_count_the_side_panel_against_the_list", () => {
    expect(peekPlacement(1350, FACET)).toBe("overlay");
    expect(peekPlacement(1400, FACET)).toBe("dock");
  });
});
