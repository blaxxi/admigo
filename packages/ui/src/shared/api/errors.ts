import { AdminError } from "@admigo/core";
import { retry } from "es-toolkit";

const MAX_NETWORK_RETRIES = 2;
const FIRST_RETRY_MS = 1000;
const LONGEST_RETRY_MS = 30_000;

export function shouldRetry(failureCount: number, error: unknown): boolean {
  return (
    error instanceof AdminError && error.kind === "network" && failureCount < MAX_NETWORK_RETRIES
  );
}

export function retryDelay(failureCount: number): number {
  return Math.min(FIRST_RETRY_MS * 2 ** failureCount, LONGEST_RETRY_MS);
}

export function withNetworkRetry<T>(run: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  return retry(run, {
    shouldRetry: (error, attempt) => shouldRetry(attempt, error),
    delay: retryDelay,
    ...(signal === undefined ? {} : { signal }),
  });
}

export interface UnauthorizedLatch {
  readonly onError: (error: unknown) => void;
  readonly onSuccess: () => void;
}

export function unauthorizedLatch(onUnauthorized: () => void): UnauthorizedLatch {
  let signalled = false;
  return {
    onError: (error) => {
      if (signalled || !(error instanceof AdminError) || error.kind !== "unauthorized") return;
      signalled = true;
      onUnauthorized();
    },
    onSuccess: () => {
      signalled = false;
    },
  };
}

export interface SessionEvents {
  readonly unauthorized: () => void;
  subscribe(listener: () => void): () => void;
}

export function createSessionEvents(): SessionEvents {
  const listeners = new Set<() => void>();
  return {
    unauthorized: () => {
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
