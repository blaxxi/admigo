import { describe, expect, it } from "vitest";
import { createHttp } from "../../src/shared/auth/http";

function answer(status: number, cancelled: string[], url: string): Response {
  const body = new ReadableStream({
    cancel: () => {
      cancelled.push(url);
    },
  });
  return new Response(body, { status, headers: { "Content-Type": "application/json" } });
}

describe("auth requests", () => {
  it("should_release_every_answer_body_it_does_not_read", async () => {
    const cancelled: string[] = [];
    const fetchFn = (input: RequestInfo | URL) =>
      Promise.resolve(answer(401, cancelled, String(input)));
    const http = createHttp("https://api.test", fetchFn as typeof fetch);

    await expect(http.user({ url: "/me" })).resolves.toBeUndefined();
    await http.call("/logout", { method: "POST" });

    expect(cancelled).toEqual(["https://api.test/me", "https://api.test/logout"]);
  });
});
