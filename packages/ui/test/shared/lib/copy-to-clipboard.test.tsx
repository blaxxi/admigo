import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import { useCopyToClipboard } from "../../../src/shared/lib/hooks/use-copy-to-clipboard";

const VALUE = "#311";
const COPIED_MS = 1000;

function stubClipboard(clipboard: Partial<Clipboard> | undefined) {
  vi.spyOn(navigator, "clipboard", "get").mockReturnValue(clipboard as Clipboard);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("useCopyToClipboard", () => {
  it("should_not_throw_when_clipboard_is_unavailable", async () => {
    stubClipboard(undefined);
    const hook = await renderHook(() => useCopyToClipboard());

    expect(() => hook.result.current.copyToClipboard(VALUE)).not.toThrow();
    expect(hook.result.current.isCopied).toBe(false);
  });

  it("should_not_log_to_console_when_writing_fails", async () => {
    stubClipboard({ writeText: () => Promise.reject(new Error("Denied")) });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const hook = await renderHook(() => useCopyToClipboard());

    await hook.act(() => {
      hook.result.current.copyToClipboard(VALUE);
    });

    expect(log).not.toHaveBeenCalled();
    expect(hook.result.current.isCopied).toBe(false);
  });

  it("should_clear_the_reset_timer_when_unmounted", async () => {
    stubClipboard({ writeText: () => Promise.resolve() });
    const hook = await renderHook(() => useCopyToClipboard({ timeout: COPIED_MS }));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    hook.result.current.copyToClipboard(VALUE);
    await vi.waitFor(() => expect(vi.getTimerCount()).toBe(1));

    await hook.unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
