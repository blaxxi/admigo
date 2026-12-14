import type { TokenStorage } from "./types";

export interface Slot<T> {
  read(): T | undefined;
  write(value: T): void;
  clear(): void;
}

const PREFIX = "admigo:auth:";

function webStorage(kind: Exclude<TokenStorage, "memory">): Storage | undefined {
  try {
    return kind === "session" ? sessionStorage : localStorage;
  } catch {
    return undefined;
  }
}

export function slot<T>(
  kind: TokenStorage,
  name: string,
  parse: (raw: unknown) => T | undefined,
): Slot<T> {
  let memory: T | undefined;
  const key = `${PREFIX}${name}`;
  const storage = kind === "memory" ? undefined : webStorage(kind);
  return {
    read() {
      if (storage === undefined) return memory;
      try {
        const text = storage.getItem(key);
        return text === null ? undefined : parse(JSON.parse(text));
      } catch {
        return undefined;
      }
    },
    write(value) {
      memory = value;
      try {
        storage?.setItem(key, JSON.stringify(value));
      } catch {
        return;
      }
    },
    clear() {
      memory = undefined;
      try {
        storage?.removeItem(key);
      } catch {
        return;
      }
    },
  };
}

export function isRecordOf<K extends string>(
  raw: unknown,
  keys: readonly K[],
): raw is Readonly<Record<K, unknown>> {
  return typeof raw === "object" && raw !== null && keys.every((key) => Object.hasOwn(raw, key));
}
