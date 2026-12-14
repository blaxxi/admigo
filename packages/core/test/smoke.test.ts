import { describe, expect, it } from "vitest";
import { VERSION } from "../src/index.js";
import pkg from "../package.json" with { type: "json" };

describe("@admigo/core", () => {
  it("should_export_package_version_when_imported", () => {
    const expected = pkg.version;

    const actual = VERSION;

    expect(actual).toBe(expected);
  });
});
