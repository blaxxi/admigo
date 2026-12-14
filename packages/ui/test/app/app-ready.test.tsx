import { describe, expect, it } from "vitest";
import { emptyLists, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

describe("app ready marker", () => {
  it("should_mark_the_document_ready_once_the_session_is_settled_and_the_route_shown", async () => {
    document.documentElement.removeAttribute("data-app-ready");

    const { screen } = await renderShell("/orders", { handlers: emptyLists() });

    await expect.element(screen.getByRole("navigation", { name: "Main" })).toBeVisible();
    await expect.poll(() => document.documentElement.getAttribute("data-app-ready")).toBe("true");
  });
});
