import { vi } from "vitest";

export const FIXED_NOW = new Date(2026, 10, 11, 12, 0, 0, 0);

export function fixClock(at: Date = FIXED_NOW): void {
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(at);
}

export function freeClock(): void {
  vi.useRealTimers();
}
