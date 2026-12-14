import { useSyncExternalStore } from "react";

const MINUTE_MS = 60_000;
const listeners = new Set<() => void>();
let now = Date.now();
let timer: ReturnType<typeof setInterval> | undefined;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  timer ??= setInterval(() => {
    now = Date.now();
    listeners.forEach((notify) => notify());
  }, MINUTE_MS);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== undefined) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

function snapshot(): number {
  if (timer === undefined && Math.abs(Date.now() - now) >= MINUTE_MS) now = Date.now();
  return now;
}

export function useMinute(): number;
export function useMinute<T>(read: (now: number) => T): T;
export function useMinute<T>(read?: (now: number) => T): T | number {
  return useSyncExternalStore(subscribe, () =>
    read === undefined ? snapshot() : read(snapshot()),
  );
}
