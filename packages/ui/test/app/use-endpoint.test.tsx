import { useMutation } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import type { RequestHandler } from "msw";
import { useState } from "react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { useEndpoint } from "../../src";
import { act } from "../act";
import { createTestAdmin } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { settled } from "../settled";
import { emptyLists, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ME = `${LUMEN_BASE_URL}/me`;
const POLL_MS = 60;
const POLLS = 3;

afterEach(() => {
  vi.useRealTimers();
});

interface Me {
  readonly name: string;
}

function isMe(raw: unknown): raw is { readonly data: Me } {
  if (typeof raw !== "object" || raw === null) return false;
  const data: unknown = Reflect.get(raw, "data");
  return typeof data === "object" && data !== null && typeof Reflect.get(data, "name") === "string";
}

function pickName(raw: unknown): Me {
  return isMe(raw) ? raw.data : { name: "" };
}

function counted(answer: (calls: number, url: URL) => Response | Promise<Response>) {
  const calls: URL[] = [];
  const handler = http.get(ME, ({ request }) => {
    const url = new URL(request.url);
    calls.push(url);
    return answer(calls.length, url);
  });
  return { calls, handler };
}

function shellWith(handlers: readonly RequestHandler[], element: ReactNode) {
  return renderShell("/pulse", {
    admin: createTestAdmin([...handlers, ...emptyLists()]),
    pages: [{ path: "/pulse", element }],
  });
}

function Profile() {
  const me = useEndpoint("me", { select: pickName });
  return (
    <section>
      <output data-testid="status">{me.status}</output>
      <output data-testid="name">{me.data?.name ?? ""}</output>
      <button type="button" onClick={me.refetch}>
        Retry
      </button>
    </section>
  );
}

function Switcher() {
  const [days, setDays] = useState("7");
  const me = useEndpoint("me", { query: { days }, select: pickName });
  return (
    <section>
      <output data-testid="name">{me.data?.name ?? ""}</output>
      <output data-testid="stale">{String(me.stale)}</output>
      <button type="button" onClick={() => setDays("30")}>
        Thirty days
      </button>
    </section>
  );
}

function Mutating() {
  const me = useEndpoint("me", { select: pickName });
  const save = useMutation({ mutationFn: () => Promise.resolve("saved") });
  return (
    <section>
      <output data-testid="name">{me.data?.name ?? ""}</output>
      <button type="button" onClick={() => save.mutate()}>
        Save
      </button>
    </section>
  );
}

function Polling() {
  const me = useEndpoint("me", {
    select: pickName,
    refetchInterval: (data) => (data?.name === "stop" ? false : POLL_MS),
  });
  return <output data-testid="name">{me.data?.name ?? ""}</output>;
}

function text(id: string): string {
  return document.querySelector(`[data-testid="${id}"]`)?.textContent ?? "";
}

describe("useEndpoint", () => {
  it("should_load_and_select_endpoint_data_when_a_page_reads_an_operation", async () => {
    const me = counted(() => HttpResponse.json({ data: { name: "Ada" } }));

    await shellWith([me.handler], <Profile />);

    await expect.poll(() => text("name")).toBe("Ada");
    expect(text("status")).toBe("ready");
  });

  it("should_report_an_error_and_recover_when_retried", async () => {
    const me = counted((calls) =>
      calls === 1
        ? HttpResponse.json({ message: "Down" }, { status: 500 })
        : HttpResponse.json({ data: { name: "Ada" } }),
    );
    const { screen } = await shellWith([me.handler], <Profile />);
    await expect.poll(() => text("status")).toBe("error");

    await act(() => userEvent.click(screen.getByRole("button", { name: "Retry" })));

    await expect.poll(() => text("name")).toBe("Ada");
    expect(text("status")).toBe("ready");
  });

  it("should_keep_the_last_data_marked_stale_when_the_input_switches", async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const me = counted(async (_calls, url) => {
      if (url.searchParams.get("days") === "30") {
        await held;
        return HttpResponse.json({ data: { name: "Thirty" } });
      }
      return HttpResponse.json({ data: { name: "Seven" } });
    });
    const { screen } = await shellWith([me.handler], <Switcher />);
    await expect.poll(() => text("name")).toBe("Seven");

    await act(() => userEvent.click(screen.getByRole("button", { name: "Thirty days" })));

    await expect.poll(() => text("stale")).toBe("true");
    expect(text("name")).toBe("Seven");
    release();
    await expect.poll(() => text("name")).toBe("Thirty");
    expect(text("stale")).toBe("false");
  });

  it("should_keep_the_last_data_when_the_switched_input_fails", async () => {
    const me = counted((_calls, url) =>
      url.searchParams.get("days") === "30"
        ? HttpResponse.json({ message: "Down" }, { status: 500 })
        : HttpResponse.json({ data: { name: "Seven" } }),
    );
    const { screen } = await shellWith([me.handler], <Switcher />);
    await expect.poll(() => text("name")).toBe("Seven");

    await act(() => userEvent.click(screen.getByRole("button", { name: "Thirty days" })));

    await expect.poll(() => me.calls.length).toBe(2);
    await expect.poll(() => text("stale")).toBe("true");
    expect(text("name")).toBe("Seven");
  });

  it("should_refetch_endpoint_data_when_any_mutation_succeeds", async () => {
    const me = counted((calls) => HttpResponse.json({ data: { name: `Call ${String(calls)}` } }));
    const { screen } = await shellWith([me.handler], <Mutating />);
    await expect.poll(() => text("name")).toBe("Call 1");

    await act(() => userEvent.click(screen.getByRole("button", { name: "Save" })));

    await expect.poll(() => text("name")).toBe("Call 2");
  });

  it("should_poll_until_the_interval_function_stops", async () => {
    const me = counted((calls) =>
      HttpResponse.json({ data: { name: calls >= POLLS ? "stop" : `Call ${String(calls)}` } }),
    );

    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"], shouldAdvanceTime: true });
    await shellWith([me.handler], <Polling />);

    await expect.poll(() => text("name")).toBe("stop");
    await act(() => {
      vi.advanceTimersByTime(POLL_MS * POLLS);
    });
    await settled();
    expect(me.calls).toHaveLength(POLLS);
  });

  it("should_not_request_when_disabled", async () => {
    const me = counted(() => HttpResponse.json({ data: { name: "Ada" } }));
    function Disabled() {
      const state = useEndpoint("me", { enabled: false });
      return <output data-testid="status">{state.status}</output>;
    }

    await shellWith([me.handler, lumen.list("orders", [])], <Disabled />);

    await expect.poll(() => text("status")).toBe("loading");
    expect(me.calls).toHaveLength(0);
  });
});
