import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { useEndpoint, useSearchState } from "../../src";
import { createTestAdmin } from "../factories";
import { LUMEN_BASE_URL } from "../msw/lumen";
import { emptyLists, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ME = `${LUMEN_BASE_URL}/me`;
const ANSWER = { data: { name: "From the action" } };

function nameOf(raw: unknown): string {
  if (typeof raw !== "object" || raw === null) return "";
  const data: unknown = Reflect.get(raw, "data");
  if (typeof data !== "object" || data === null) return "";
  const name: unknown = Reflect.get(data, "name");
  return typeof name === "string" ? name : "";
}

function Seeded() {
  const me = useEndpoint("me", { initial: ANSWER, select: nameOf });
  return <output data-testid="name">{me.data ?? ""}</output>;
}

function Lookup() {
  const [sku, setSku] = useSearchState("sku");
  return (
    <section>
      <output data-testid="sku">{sku ?? "none"}</output>
      <button type="button" onClick={() => setSku("DESK8LAMP25128028")}>
        Pick
      </button>
      <button type="button" onClick={() => setSku(undefined)}>
        Clear
      </button>
    </section>
  );
}

describe("Custom page state", () => {
  it("should_use_an_answer_already_in_hand_without_fetching_it_again", async () => {
    let calls = 0;
    const handler = http.get(ME, () => {
      calls += 1;
      return HttpResponse.json({ data: { name: "Fetched" } });
    });
    const { screen } = await renderShell("/pulse", {
      admin: createTestAdmin([handler, ...emptyLists()]),
      pages: [{ path: "/pulse", element: <Seeded /> }],
    });

    await expect.element(screen.getByTestId("name")).toHaveTextContent("From the action");
    expect(calls).toBe(0);
  });

  it("should_keep_page_state_in_the_address", async () => {
    const { screen, router } = await renderShell("/pulse?sku=SOFA4GREY80061972", {
      admin: createTestAdmin(emptyLists()),
      pages: [{ path: "/pulse", element: <Lookup /> }],
    });

    await expect.element(screen.getByTestId("sku")).toHaveTextContent("SOFA4GREY80061972");
    await userEvent.click(screen.getByRole("button", { name: "Pick" }));
    await expect.element(screen.getByTestId("sku")).toHaveTextContent("DESK8LAMP25128028");
    expect(router.state.location.href).toContain("sku=DESK8LAMP25128028");
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    await expect.element(screen.getByTestId("sku")).toHaveTextContent("none");
    expect(router.state.location.href).not.toContain("sku=");
  });
});
