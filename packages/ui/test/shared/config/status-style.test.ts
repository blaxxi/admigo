import { describe, expect, it } from "vitest";
import { statusStyle } from "../../../src/shared/config";
import type { StatusStyles } from "../../../src/shared/config";

const STATUSES: StatusStyles = {
  "tasks.status": {
    backlog: { glyph: "dashed", hue: "neutral" },
    in_progress: { glyph: "half", hue: "amber" },
  },
  "tasks.priority": {
    low: { glyph: "dashed", hue: "neutral" },
    medium: { glyph: "half", hue: "blue" },
    high: { glyph: "filled", hue: "amber" },
    urgent: { glyph: "filled", hue: "red" },
  },
  "incidents.severity": {
    minor: { glyph: "dashed", hue: "neutral" },
    major: { glyph: "half", hue: "amber" },
    critical: { glyph: "filled", hue: "red" },
  },
};

function glyphs(resource: string, field: string, values: readonly string[]): string[] {
  return values.map((value) => statusStyle(STATUSES, resource, field, value)?.glyph ?? "");
}

describe("statusStyle", () => {
  it("should_keep_the_lifecycle_glyphs_when_the_field_is_a_workflow_status", () => {
    expect(glyphs("tasks", "status", ["backlog", "in_progress"])).toEqual(["dashed", "half"]);
  });

  it("should_use_rising_signal_glyphs_and_an_alert_on_top_when_the_field_is_a_priority", () => {
    expect(glyphs("tasks", "priority", ["low", "medium", "high", "urgent"])).toEqual([
      "signal-low",
      "signal-medium",
      "signal-high",
      "alert",
    ]);
  });

  it("should_spread_signal_glyphs_over_the_levels_when_a_severity_has_three", () => {
    expect(glyphs("incidents", "severity", ["minor", "major", "critical"])).toEqual([
      "signal-low",
      "signal-medium",
      "signal-high",
    ]);
  });

  it("should_keep_the_configured_hue_when_the_glyph_is_derived_from_the_level", () => {
    expect(statusStyle(STATUSES, "tasks", "priority", "urgent")?.hue).toBe("red");
  });
});
