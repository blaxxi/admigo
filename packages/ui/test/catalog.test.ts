import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { BUILT_IN_KINDS } from "../src/app/kinds";
import { BUILDING_BLOCKS, FIELD_KINDS } from "../src/catalog";

const INDEX = new URL("../src/index.ts", import.meta.url);
const NOT_BLOCKS = new Set(["AdmigoApp"]);
const COMPONENT = /^[A-Z]/;

async function exportedComponents(): Promise<readonly string[]> {
  const source = await readFile(INDEX, "utf8");
  const [values] = source.split("export type");
  return [...(values ?? "").matchAll(/\b([A-Za-z]+),/g)]
    .map(([, name]) => name ?? "")
    .filter((name) => COMPONENT.test(name) && !NOT_BLOCKS.has(name));
}

describe("building block catalog", () => {
  it("should_describe_every_exported_component_when_listing_blocks", async () => {
    const exported = await exportedComponents();

    const described = BUILDING_BLOCKS.map(({ name }) => name);

    expect([...described].sort()).toEqual([...exported].sort());
  });

  it("should_show_each_block_in_its_usage_when_listing_blocks", () => {
    for (const block of BUILDING_BLOCKS) {
      expect(block.usage).toContain(`<${block.name}`);
      expect(block.summary.length).toBeGreaterThan(0);
    }
  });

  it("should_list_every_built_in_field_kind_with_its_display_config", () => {
    const listed = FIELD_KINDS.map(({ name }) => name);

    expect(listed).toEqual(BUILT_IN_KINDS.map(({ name }) => name));
    for (const kind of FIELD_KINDS) {
      expect(kind.usage).toContain(`kind: "${kind.name}"`);
      expect(kind.summary.length).toBeGreaterThan(0);
    }
  });
});
