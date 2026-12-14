import { describe, expect, it } from "vitest";
import { displayVersion } from "../../../src/shared/lib/runtime/version";

describe("displayVersion", () => {
  it("should_show_a_release_as_is", () => {
    expect(displayVersion("1.2.0")).toBe("1.2.0");
  });

  it("should_show_a_pre_release_as_is", () => {
    expect(displayVersion("1.0.0-beta.3")).toBe("1.0.0-beta.3");
  });

  it("should_show_a_dev_build_as_its_short_commit", () => {
    expect(displayVersion("v1.0.0-beta.3-14-gabc1234def")).toBe("dev · abc1234");
    expect(displayVersion("0.0.0-dev+abc1234def")).toBe("dev · abc1234");
  });

  it("should_hide_an_unknown_or_unreleased_version", () => {
    expect(displayVersion("0.0.0")).toBeUndefined();
    expect(displayVersion("")).toBeUndefined();
    expect(displayVersion("unknown")).toBeUndefined();
  });
});
