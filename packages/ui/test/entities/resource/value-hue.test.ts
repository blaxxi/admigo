import { describe, expect, it } from "vitest";
import { valueHue } from "../../../src/entities/resource/model/value-hue";
import { entityHue } from "../../../src/shared/lib/entity-hue";

const NO_STATUSES = {};

describe("value hue", () => {
  it("should_give_an_unstyled_enum_value_the_hue_of_its_tag_chip", () => {
    expect(valueHue(NO_STATUSES, "memberships", "role", "viewer")).toBe(
      entityHue("memberships.role:viewer"),
    );
  });

  it("should_prefer_the_configured_status_hue", () => {
    const statuses = {
      "orders.status": { paid: { hue: "green" as const, glyph: "check" as const } },
    };

    expect(valueHue(statuses, "orders", "status", "paid")).toBe("green");
  });
});
