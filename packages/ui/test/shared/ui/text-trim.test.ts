import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SOURCE = new URL("../../../src/", import.meta.url).pathname;
const CLASS_TEXT = /"[^"\n]*"|`[^`]*`/g;
const TRIMMED = /(?:^|[\s"`])trim-cap(?=[\s"`]|$)/;
const CLIPPING = /(?:^|[\s"`])(?:truncate|overflow-hidden|overflow-clip|line-clamp-\d)(?=[\s"`]|$)/;

function sources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sources(path);
    return entry.name.endsWith(".tsx") ? [path] : [];
  });
}

describe("trimmed text", () => {
  it("should_never_clip_a_cap_trimmed_text_box_when_classes_are_combined", () => {
    const offenders = sources(SOURCE).flatMap((path) =>
      [...readFileSync(path, "utf8").matchAll(CLASS_TEXT)]
        .map((match) => match[0])
        .filter((text) => TRIMMED.test(text) && CLIPPING.test(text))
        .map((text) => `${path.slice(SOURCE.length)}: ${text}`),
    );

    expect(offenders).toEqual([]);
  });
});
