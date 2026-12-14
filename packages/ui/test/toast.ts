import { expect, vi } from "vitest";
import { cleanup } from "vitest-browser-react";
import { toast } from "../src/shared/ui/ding/ding-toaster";

const TITLE = ".tst-copy:not(.tst-ghost) .tst-title";

export function toastTitle(): HTMLElement | null {
  return document.querySelector<HTMLElement>(TITLE);
}

export async function expectToast(title: string): Promise<void> {
  await expect.poll(toastTitle).toHaveTextContent(title);
  await expect.element(toastTitle()).toBeVisible();
}

export async function clearToasts(): Promise<void> {
  await cleanup();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    toast.dismiss(undefined, { immediate: true });
    await vi.runOnlyPendingTimersAsync();
  } finally {
    vi.useRealTimers();
  }
}
