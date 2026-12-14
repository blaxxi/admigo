import { describe, expect, it } from "vitest";
import { entityHue } from "../../../src/shared/lib/entity-hue";
import { ENTITY_HUES } from "../../../src/shared/config/tokens";

const RECORD_KEY = "customers:42";
const SAMPLE_SIZE = 500;
const CHROMATIC_HUES = [...ENTITY_HUES];
const KNOWN_KEYS = [
  { key: "", hue: CHROMATIC_HUES[0x811c9dc5 % CHROMATIC_HUES.length] },
  { key: "a", hue: CHROMATIC_HUES[0xe40c292c % CHROMATIC_HUES.length] },
  { key: "foobar", hue: CHROMATIC_HUES[0xbf9cf968 % CHROMATIC_HUES.length] },
];

describe("entityHue", () => {
  it("should_return_same_hue_when_key_repeats", () => {
    const first = entityHue(RECORD_KEY);

    const second = entityHue(RECORD_KEY);

    expect(second).toBe(first);
  });

  it.each(KNOWN_KEYS)("should_hash_with_fnv1a_when_key_is_known ($key)", ({ key, hue }) => {
    const result = entityHue(key);

    expect(result).toBe(hue);
  });

  it("should_spread_over_every_entity_hue_when_keys_vary", () => {
    const keys = Array.from({ length: SAMPLE_SIZE }, (_, index) => `orders:${index}`);

    const hues = new Set(keys.map(entityHue));

    expect([...hues].sort()).toEqual([...CHROMATIC_HUES].sort());
  });

  it("should_hash_utf16_code_units_when_key_is_cyrillic", () => {
    const key = "customers:Анастасия";

    const result = entityHue(key);

    expect(CHROMATIC_HUES).toContain(result);
  });
});
