import { afterEach, describe, expect, it, vi } from "vitest";
import { whenIdle } from "../../../src/shared/lib/runtime/when-idle";

const IDLE_ID = 7;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function stubIdle() {
  const requestIdleCallback = vi.fn<(task: () => void, options?: object) => number>(() => IDLE_ID);
  const cancelIdleCallback = vi.fn();
  vi.stubGlobal("requestIdleCallback", requestIdleCallback);
  vi.stubGlobal("cancelIdleCallback", cancelIdleCallback);
  return { requestIdleCallback, cancelIdleCallback };
}

describe("whenIdle", () => {
  it("should_run_the_task_when_the_browser_is_idle", () => {
    const idle = stubIdle();
    vi.stubGlobal("navigator", {});
    const task = vi.fn();

    whenIdle(task);
    idle.requestIdleCallback.mock.calls[0]?.[0]();

    expect(task).toHaveBeenCalledOnce();
    expect(idle.requestIdleCallback.mock.calls[0]?.[1]).toHaveProperty("timeout");
  });

  it("should_cancel_the_idle_task_when_disposed", () => {
    const idle = stubIdle();
    vi.stubGlobal("navigator", {});

    whenIdle(vi.fn())();

    expect(idle.cancelIdleCallback).toHaveBeenCalledWith(IDLE_ID);
  });

  it("should_fall_back_to_a_timer_when_idle_callbacks_are_missing", () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestIdleCallback", undefined);
    vi.stubGlobal("navigator", {});
    const task = vi.fn();

    whenIdle(task);
    vi.runAllTimers();

    expect(task).toHaveBeenCalledOnce();
  });

  it("should_skip_the_task_when_the_user_saves_data", () => {
    vi.useFakeTimers();
    const idle = stubIdle();
    vi.stubGlobal("navigator", { connection: { saveData: true } });
    const task = vi.fn();

    whenIdle(task);
    vi.runAllTimers();

    expect(idle.requestIdleCallback).not.toHaveBeenCalled();
    expect(task).not.toHaveBeenCalled();
  });
});
