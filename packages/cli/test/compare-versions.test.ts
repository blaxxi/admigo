import { describe, expect, it } from "vitest";
import { compareVersions } from "../src/commands/upgrade.js";

describe("compareVersions", () => {
  it.each([
    ["1.0.0-beta.10", "1.0.0-beta.9", 1],
    ["^1.0.0", "1.0.0-beta.9", 1],
    ["1.2.0", "~1.10.0", -1],
    ["1.0.0-RC.1", "1.0.0-beta.1", -1],
    ["v1.0.0", "1.0.0", 0],
    ["latest", "1.0.0", 0],
  ])("should_order_%s_and_%s_as_semver_does", (left, right, order) => {
    expect(Math.sign(compareVersions(left, right))).toBe(order);
  });
});
