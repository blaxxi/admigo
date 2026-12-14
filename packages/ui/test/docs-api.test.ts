import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const DOCS = [
  new URL("../README.md", import.meta.url),
  new URL("../../cli/skills/admigo-customize/references/lists.md", import.meta.url),
  new URL("../../cli/skills/admigo-customize/references/blocks.md", import.meta.url),
  new URL("../../../llms-full.txt", import.meta.url),
];
const RETIRED = ["pages[].nav", "a page with `nav`", "page with nav"];

describe("documented navigation api", () => {
  it.each(DOCS.map((url) => [url.pathname.split("/").slice(-2).join("/"), url] as const))(
    "should_name_pages_in_the_navigation_by_label_when_documenting_them (%s)",
    async (_name, url) => {
      const text = await readFile(url, "utf8");

      for (const retired of RETIRED) expect(text).not.toContain(retired);
    },
  );
});
