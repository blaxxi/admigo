import type { Id } from "@admigo/core";
import { isId } from "@admigo/core/primitives";

export function idOf(value: unknown): Id | undefined {
  return isId(value) ? value : undefined;
}

export function filledText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

export function toNumber(value: unknown): number | undefined {
  const number = filledText(value) === undefined ? value : Number(value);
  return typeof number === "number" && Number.isFinite(number) ? number : undefined;
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
