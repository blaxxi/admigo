const IDLE_TIMEOUT_MS = 2000;
const FALLBACK_DELAY_MS = 200;

function savesData(): boolean {
  const connection: unknown = Reflect.get(navigator, "connection");
  return typeof connection === "object" && connection !== null
    ? Reflect.get(connection, "saveData") === true
    : false;
}

export function whenIdle(task: () => void): () => void {
  if (savesData()) return () => undefined;
  if (typeof globalThis.requestIdleCallback === "function") {
    const id = requestIdleCallback(task, { timeout: IDLE_TIMEOUT_MS });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(task, FALLBACK_DELAY_MS);
  return () => clearTimeout(id);
}
