import { describe, expect, it } from "vitest";
import { isSignedUrl } from "../../../src/shared/api/signed-urls";

describe("signed urls", () => {
  it("should_recognise_urls_that_carry_an_expiring_signature", () => {
    expect(isSignedUrl("https://cdn.test/a.jpg?X-Amz-Signature=abc&X-Amz-Expires=60")).toBe(true);
    expect(isSignedUrl("https://cdn.test/a.jpg?expires=1700000000&signature=abc")).toBe(true);
    expect(isSignedUrl("/storage/a.jpg?token=abc")).toBe(true);
    expect(isSignedUrl("https://cdn.test/a.jpg")).toBe(false);
    expect(isSignedUrl("https://cdn.test/a.jpg?w=200")).toBe(false);
  });
});
