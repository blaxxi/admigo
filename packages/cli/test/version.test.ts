import { expect, it } from "vitest";
import { rangeOf } from "../src/version.js";

it("should_pin_a_prerelease_build_exactly", () => {
  expect(rangeOf("1.0.0-beta.2-local.two.1")).toBe("1.0.0-beta.2-local.two.1");
  expect(rangeOf("2.1.0-rc.1")).toBe("2.1.0-rc.1");
});

it("should_allow_compatible_updates_of_a_release", () => {
  expect(rangeOf("1.2.3")).toBe("^1.2.3");
  expect(rangeOf("1.2.3+build.5")).toBe("^1.2.3+build.5");
});
