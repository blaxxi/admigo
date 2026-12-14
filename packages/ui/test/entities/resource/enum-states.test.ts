import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { inferStatuses, valueHue } from "../../../src/entities/resource";
import type { StatusStyles } from "../../../src/shared/config";

const STATE_HUES: ReadonlySet<string> = new Set(["red", "orange", "amber", "green"]);
const NONE: StatusStyles = {};

function field(name: string, values: readonly string[]): FieldDef {
  return {
    name,
    type: "enum",
    label: name,
    nullable: false,
    readOnly: true,
    required: true,
    enumValues: values,
  };
}

function providers(...fields: readonly FieldDef[]): ResourceDef {
  return {
    name: "providers",
    label: "Providers",
    path: "/providers",
    idField: "id",
    fields: [{ ...field("id", []), type: "string" }, ...fields],
    operations: { list: true, get: false, create: false, update: false, delete: false },
  };
}

describe("state-like enums", () => {
  it("should_color_state_values_by_meaning_when_no_style_is_configured", () => {
    const def = providers(
      field("state", ["on", "off", "not_configured", "failed", "stale", "fresh"]),
    );

    const styles = inferStatuses([def], NONE)["providers.state"];

    expect(styles?.["on"]?.hue).toBe("green");
    expect(styles?.["fresh"]?.hue).toBe("green");
    expect(styles?.["failed"]?.hue).toBe("red");
    expect(styles?.["stale"]?.hue).toBe("amber");
    expect(styles?.["off"]?.hue).toBe("neutral");
    expect(styles?.["not_configured"]?.hue).toBe("neutral");
  });

  it("should_keep_configured_styles_when_a_state_is_styled_by_hand", () => {
    const def = providers(field("status", ["on", "off"]));
    const configured: StatusStyles = {
      "providers.status": { on: { glyph: "half", hue: "blue" } },
    };

    const styles = inferStatuses([def], configured);

    expect(styles["providers.status"]).toEqual(configured["providers.status"]);
  });

  it("should_leave_descriptive_enums_unstyled_when_their_name_is_not_a_state", () => {
    const def = providers(field("unit", ["units", "calls"]), field("countedIn", ["database"]));

    const styles = inferStatuses([def], NONE);

    expect(Object.keys(styles)).toEqual([]);
  });

  it("should_keep_state_hues_for_states_when_a_value_has_no_known_meaning", () => {
    const def = providers(field("health", ["mystery"]));

    const hue = inferStatuses([def], NONE)["providers.health"]?.["mystery"]?.hue;

    expect(STATE_HUES.has(hue ?? "red")).toBe(false);
  });
});

describe("descriptive enum hues", () => {
  it.each(["units", "calls", "requests", "database", "process", "organizer", "fresh", "on"])(
    "should_not_give_%s_a_state_hue_when_the_enum_describes_a_thing",
    (value) => {
      expect(STATE_HUES.has(valueHue(NONE, "providers", "unit", value))).toBe(false);
    },
  );
});
