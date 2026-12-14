import type { Id } from "../model/index.js";

export function isId(value: unknown): value is Id {
  return (typeof value === "string" && value !== "") || typeof value === "number";
}

function isPart(value: unknown): value is Id {
  return typeof value === "string" || typeof value === "number";
}

export function compositeKeyParts(id: Id): readonly Id[] | undefined {
  if (typeof id !== "string" || !id.startsWith("[")) return undefined;
  try {
    const parts: unknown = JSON.parse(id);
    return Array.isArray(parts) && parts.length > 1 && parts.every(isPart) ? parts : undefined;
  } catch {
    return undefined;
  }
}
