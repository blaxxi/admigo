import { clear, createStore, del, get, set } from "idb-keyval";
import type { UseStore } from "idb-keyval";
import type { Slot } from "./storage";

export interface RememberOption {
  readonly days: number;
}

export interface Kept<T> {
  read(): Promise<T | undefined>;
  write(value: T, keep?: boolean): Promise<void>;
  clear(): Promise<void>;
}

interface Sealed {
  readonly key: CryptoKey;
  readonly iv: Uint8Array<ArrayBuffer>;
  readonly data: ArrayBuffer;
  readonly expiresAt: number;
}

const DAY_MS = 86_400_000;
const IV_BYTES = 12;
const CIPHER = { name: "AES-GCM", length: 256 } as const;

let shared: UseStore | undefined;

function vault(): UseStore | undefined {
  try {
    shared ??= createStore("admigo-auth", "kept");
    return shared;
  } catch {
    return undefined;
  }
}

function isSealed(raw: unknown): raw is Sealed {
  return (
    typeof raw === "object" &&
    raw !== null &&
    Reflect.get(raw, "key") instanceof CryptoKey &&
    Reflect.get(raw, "iv") instanceof Uint8Array &&
    Reflect.get(raw, "data") instanceof ArrayBuffer &&
    typeof Reflect.get(raw, "expiresAt") === "number"
  );
}

function bound(expiresAt: number): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(String(expiresAt));
}

async function seal(value: unknown, expiresAt: number): Promise<Sealed> {
  const key = await crypto.subtle.generateKey(CIPHER, false, ["encrypt", "decrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const data = await crypto.subtle.encrypt(
    { name: CIPHER.name, iv, additionalData: bound(expiresAt) },
    key,
    new TextEncoder().encode(JSON.stringify(value)),
  );
  return { key, iv, data, expiresAt };
}

async function unseal(sealed: Sealed): Promise<unknown> {
  const plain = await crypto.subtle.decrypt(
    { name: CIPHER.name, iv: sealed.iv, additionalData: bound(sealed.expiresAt) },
    sealed.key,
    sealed.data,
  );
  return JSON.parse(new TextDecoder().decode(plain));
}

export async function clearKept(): Promise<void> {
  const store = vault();
  if (store !== undefined) await clear(store).catch(() => undefined);
}

export function kept<T>(
  base: Slot<T>,
  name: string,
  parse: (raw: unknown) => T | undefined,
  remember: RememberOption | undefined,
): Kept<T> {
  const id = `admigo:auth:${name}`;
  let held: { readonly value: T; readonly expiresAt: number } | undefined;
  let loading: Promise<void> | undefined;

  async function forget(): Promise<void> {
    held = undefined;
    if (remember === undefined) return;
    const store = vault();
    if (store !== undefined) await del(id, store).catch(() => undefined);
  }

  async function load(): Promise<void> {
    const store = vault();
    if (store === undefined) return;
    try {
      const raw: unknown = await get(id, store);
      if (!isSealed(raw)) return;
      if (raw.expiresAt <= Date.now()) {
        await forget();
        return;
      }
      const value = parse(await unseal(raw));
      if (value === undefined) await forget();
      else held = { value, expiresAt: raw.expiresAt };
    } catch {
      await forget();
    }
  }

  async function heldValue(): Promise<T | undefined> {
    if (remember === undefined) return undefined;
    loading ??= load();
    await loading;
    if (held !== undefined && held.expiresAt <= Date.now()) await forget();
    return held?.value;
  }

  async function sealed(value: T, expiresAt: number): Promise<boolean> {
    const store = vault();
    if (store === undefined) return false;
    try {
      await set(id, await seal(value, expiresAt), store);
      return true;
    } catch {
      return false;
    }
  }

  async function keep(value: T, expiresAt: number): Promise<void> {
    loading = Promise.resolve();
    held = { value, expiresAt };
    base.clear();
    if (await sealed(value, expiresAt)) return;
    held = undefined;
    base.write(value);
  }

  return {
    async read() {
      return base.read() ?? (await heldValue());
    },
    async write(value, keepIt) {
      const previous = held?.expiresAt;
      const keeping = keepIt ?? previous !== undefined;
      if (remember !== undefined && keeping) {
        await keep(
          value,
          keepIt === true || previous === undefined
            ? Date.now() + remember.days * DAY_MS
            : previous,
        );
        return;
      }
      loading = Promise.resolve();
      await forget();
      base.write(value);
    },
    async clear() {
      base.clear();
      loading = Promise.resolve();
      await forget();
    },
  };
}
