import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isInside, optionalText } from "../src/internal/files.js";

let root = "";

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "admigo-files-"));
});

afterEach(() => rm(root, { recursive: true, force: true }));

describe("isInside", () => {
  it.each([
    [".", true],
    ["app/src", true],
    ["..fonts/inter.woff2", true],
    ["..", false],
    ["../other", false],
  ])("should_tell_whether_%s_stays_in_the_project", (path, expected) => {
    expect(isInside(root, join(root, path))).toBe(expected);
  });
});

describe("optionalText", () => {
  it("should_read_text_or_nothing_when_the_file_may_be_missing", async () => {
    const file = join(root, "a.txt");
    await writeFile(file, "a");

    expect(await optionalText(file)).toBe("a");
    expect(await optionalText(join(root, "b.txt"))).toBeUndefined();
    expect(await optionalText(join(file, "c.txt"))).toBeUndefined();
  });
});
