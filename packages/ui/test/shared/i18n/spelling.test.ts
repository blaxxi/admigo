import { readdirSync, readFileSync } from "node:fs";
import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { humanize } from "../../../src/shared/i18n/label";
import en from "../../../src/shared/i18n/locales/en/admigo";
import { DEMO_ADMINS, demoDefs } from "../../demo-configs";

const BRITISH =
  /\b(colour|cancell(?:ed|ing)|behaviour|organis(?:ation|e|ed|ing)|favourite|analys(?:e|ed|ing)|grey|centre|catalogue|licence|labeled|honour|modelled|travelled|programme|recognis(?:e|ed))s?\b/i;
const DEMO_CONFIGS = [
  "../../../../../examples/lumen-store/admin/src/admin.config.ts",
  "../../../../../examples/lumen-store/admin/src/app/main.tsx",
  "../../../../../examples/teamflow/admin/src/admin.config.ts",
  "../../../../../examples/teamflow/admin/src/app/main.tsx",
  "../../../../../examples/fleetwatch/admin/src/admin.config.ts",
  "../../../../../examples/fleetwatch/admin/src/app/main.tsx",
];

const EXAMPLES = "../../../../../examples/";
const SEED_FILES = [
  "teamflow/seed.sql",
  "fleetwatch/fleetwatch/seed.py",
  ...["seeders", "factories"].flatMap((folder) =>
    readdirSync(new URL(`${EXAMPLES}lumen-store/database/${folder}/`, import.meta.url))
      .filter((name) => name.endsWith(".php"))
      .map((name) => `lumen-store/database/${folder}/${name}`),
  ),
];

function enumLabels(field: FieldDef): string[] {
  return (field.enumValues ?? []).map(
    (value) => field.enumLabels?.[String(value)] ?? humanize(value),
  );
}

function literals(path: string): string[] {
  const source = readFileSync(new URL(`${EXAMPLES}${path}`, import.meta.url), "utf8");
  return [...source.matchAll(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g)].map((match) => match[0]);
}

function texts(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "object" && value !== null) return Object.values(value).flatMap(texts);
  return [];
}

const ADAPTER_WIRING = /^export const restOptions = [\s\S]*?^}[^\n]*$/m;

function quoted(path: string): string[] {
  const source = readFileSync(new URL(path, import.meta.url), "utf8").replace(ADAPTER_WIRING, "");
  return [...source.matchAll(/"([^"\\]|\\.)*"/g)].map((match) => match[0]);
}

describe("American English", () => {
  it("should_spell_every_english_message_the_american_way", () => {
    expect(texts(en).filter((text) => BRITISH.test(text))).toEqual([]);
  });

  it.each(DEMO_CONFIGS)("should_spell_the_demo_texts_in_%s_the_american_way", (path) => {
    expect(quoted(path).filter((text) => BRITISH.test(text))).toEqual([]);
  });

  it.each(SEED_FILES)("should_spell_the_seed_texts_in_%s_the_american_way", (path) => {
    const prose = literals(path).filter((text) => /\s/.test(text));

    expect(prose.filter((text) => BRITISH.test(text))).toEqual([]);
  });

  it.each(DEMO_ADMINS)("should_label_every_enum_value_of_%s_the_american_way", async (admin) => {
    const labels = (await demoDefs(admin)).flatMap((def) => def.fields.flatMap(enumLabels));

    expect(labels.filter((text) => BRITISH.test(text))).toEqual([]);
  });
});
