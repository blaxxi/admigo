import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import { useMinute } from "../../../src/shared/lib";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

afterEach(() => {
  vi.useRealTimers();
});

describe("useMinute", () => {
  it("should_read_the_current_time_when_the_clock_moved_since_the_last_reader", async () => {
    const later = new Date(Date.now() + DAY_MS);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(later);

    const hook = await renderHook(() => useMinute());

    expect(hook.result.current).toBe(later.getTime());
  });

  it("should_read_the_current_time_when_the_clock_moved_back", async () => {
    const earlier = new Date(Date.now() - DAY_MS);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(earlier);

    const hook = await renderHook(() => useMinute());

    expect(hook.result.current).toBe(earlier.getTime());
  });
});
