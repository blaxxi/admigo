import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import { useDelayedVisibility } from "../../../src/shared/lib";

const BEFORE_DELAY_MS = 100;
const DELAY_MS = 150;
const MIN_VISIBLE_MS = 300;
const LONG_AFTER_MS = 1000;

async function renderVisibility() {
  return renderHook(
    (props?: { readonly active: boolean }) => useDelayedVisibility(props?.active ?? true),
    {
      initialProps: { active: true },
    },
  );
}

describe("useDelayedVisibility", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("should_hide_skeleton_when_load_finishes_before_150ms", async () => {
    const hook = await renderVisibility();

    await hook.act(() => vi.advanceTimersByTime(BEFORE_DELAY_MS));
    await hook.rerender({ active: false });
    await hook.act(() => vi.advanceTimersByTime(LONG_AFTER_MS));

    expect(hook.result.current).toBe(false);
  });

  it("should_show_skeleton_when_load_takes_150ms", async () => {
    const hook = await renderVisibility();

    await hook.act(() => vi.advanceTimersByTime(DELAY_MS));

    expect(hook.result.current).toBe(true);
  });

  it("should_keep_skeleton_300ms_when_it_appeared", async () => {
    const hook = await renderVisibility();
    await hook.act(() => vi.advanceTimersByTime(DELAY_MS));

    await hook.rerender({ active: false });
    await hook.act(() => vi.advanceTimersByTime(MIN_VISIBLE_MS - 1));
    const held = hook.result.current;
    await hook.act(() => vi.advanceTimersByTime(1));

    expect(held).toBe(true);
    expect(hook.result.current).toBe(false);
  });
});
