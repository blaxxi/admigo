import { ENTITY_HUES, VALUE_HUES } from "@/shared/config";
import type { EntityHue } from "@/shared/config";

const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const FIRST: EntityHue = "red";
const FIRST_VALUE: EntityHue = "teal";

function fnv1a(key: string): number {
  let hash = FNV_OFFSET_BASIS;
  for (let index = 0; index < key.length; index += 1) {
    hash = Math.imul(hash ^ key.charCodeAt(index), FNV_PRIME) >>> 0;
  }
  return hash;
}

export function entityHue(key: string): EntityHue {
  return ENTITY_HUES[fnv1a(key) % ENTITY_HUES.length] ?? FIRST;
}

export function valueIdentityHue(key: string): EntityHue {
  return VALUE_HUES[fnv1a(key) % VALUE_HUES.length] ?? FIRST_VALUE;
}
