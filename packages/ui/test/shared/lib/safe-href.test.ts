import { describe, expect, it } from "vitest";
import { safeHref } from "../../../src/shared/lib";

const UNSAFE = [
  "javascript:alert(1)",
  "JaVaScRiPt:alert(1)",
  "  javascript:alert(1)",
  "\u0001javascript:alert(1)",
  "java\tscript:alert(1)",
  "data:text/html,<script>alert(1)</script>",
  "vbscript:msgbox(1)",
  "file:///etc/passwd",
];

const SAFE = [
  "https://example.test/a?b=1",
  "http://example.test/",
  "mailto:ann@example.test",
  "tel:+15550100",
  "/orders/22?tab=billing",
  "?page=2",
  "#notes",
];

describe("safe hrefs", () => {
  it.each(UNSAFE)("should_refuse_%s", (href) => {
    expect(safeHref(href)).toBeUndefined();
  });

  it.each(SAFE)("should_keep_%s", (href) => {
    expect(safeHref(href)).toBeDefined();
  });

  it("should_read_a_protocol_relative_url_as_a_web_link", () => {
    expect(safeHref("//evil.test/x")).toBe("//evil.test/x");
  });
});

describe("download hrefs", () => {
  it("should_keep_data_and_blob_urls_only_for_downloads", () => {
    const file = "data:text/csv,a%2Cb";

    expect(safeHref(file)).toBeUndefined();
    expect(safeHref(file, { download: true })).toBe(file);
    expect(safeHref("javascript:alert(1)", { download: true })).toBeUndefined();
  });
});
