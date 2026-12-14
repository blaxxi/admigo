import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { RefreshButton, RefreshNotice, useEndpoint } from "../../src";
import { createTestAdmin } from "../factories";
import { LUMEN_BASE_URL } from "../msw/lumen";
import { emptyLists, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ME = `${LUMEN_BASE_URL}/me`;
const UPDATED = /^Updated \S/u;

function Health() {
  const me = useEndpoint("me");
  return (
    <section>
      <RefreshButton endpoint={me} showUpdated />
    </section>
  );
}

describe("RefreshButton over endpoint data", () => {
  it("should_refetch_the_endpoint_and_show_when_it_was_updated", async () => {
    let calls = 0;
    const handler = http.get(ME, () => {
      calls += 1;
      return HttpResponse.json({ data: { name: `Call ${String(calls)}` } });
    });
    const { screen } = await renderShell("/pulse", {
      admin: createTestAdmin([handler, ...emptyLists()]),
      pages: [{ path: "/pulse", element: <Health /> }],
    });

    const button = screen.getByRole("button", { name: "Refresh" });
    await expect.element(button).toBeVisible();
    await expect.poll(() => calls).toBe(1);
    await expect.element(screen.getByText(UPDATED)).toBeVisible();

    await userEvent.click(button);

    await expect.poll(() => calls).toBe(2);
  });
});

function Pulse() {
  const me = useEndpoint("me", {
    select: (raw) => (raw as { readonly data: { readonly name: string } }).data.name,
  });
  return (
    <section>
      <RefreshButton endpoint={me} />
      <RefreshNotice endpoint={me} message="Couldn’t refresh — showing data from {time}" />
      <p>{me.data}</p>
    </section>
  );
}

describe("RefreshNotice over endpoint data", () => {
  it("should_keep_the_data_and_offer_a_retry_when_a_refresh_fails", async () => {
    let calls = 0;
    const handler = http.get(ME, () => {
      calls += 1;
      return calls === 2
        ? HttpResponse.json({ message: "Down" }, { status: 500 })
        : HttpResponse.json({ data: { name: `Call ${String(calls)}` } });
    });
    const { screen } = await renderShell("/pulse", {
      admin: createTestAdmin([handler, ...emptyLists()]),
      pages: [{ path: "/pulse", element: <Pulse /> }],
    });
    await expect.element(screen.getByText("Call 1")).toBeVisible();
    expect(screen.getByText(/Couldn’t refresh/u).query()).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));

    await expect
      .element(screen.getByText(/^Couldn’t refresh — showing data from \S/u))
      .toBeVisible();
    await expect.element(screen.getByText("Call 1")).toBeVisible();

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    await expect.element(screen.getByText("Call 3")).toBeVisible();
    expect(screen.getByText(/Couldn’t refresh/u).query()).toBeNull();
  });
});
