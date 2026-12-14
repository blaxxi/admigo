import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { isRecord } from "@admigo/core/primitives";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");
const LICENSES = new Set(["MIT", "Apache-2.0", "ISC", "BSD-2-Clause", "BSD-3-Clause"]);
const SHORT_SHA = /^[0-9a-f]{12}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const EXACT = /^\d+\.\d+\.\d+$/;
const REQUIRED = ["path", "name", "upstream", "registry", "fetched", "license", "copyright"];

type Entry = Readonly<Record<string, unknown>>;

function json(file: string): Entry {
  const value: unknown = JSON.parse(readFileSync(join(ROOT, file), "utf8"));
  if (!isRecord(value)) throw new Error(`${file} is not an object`);
  return value;
}

function record(value: unknown): Entry {
  return isRecord(value) ? value : {};
}

function text(entry: Entry, key: string): string {
  const value = entry[key];
  return typeof value === "string" ? value : "";
}

const kits: readonly Entry[] = (() => {
  const list = json("vendor.json")["kits"];
  return Array.isArray(list) ? list.map(record) : [];
})();
const components = json("components.json");
const pkg = json("package.json");

describe("vendoring manifest", () => {
  it("should_record_every_registry_kit_and_nothing_else", () => {
    const expected = [
      basename(text(record(components["aliases"]), "ui")),
      ...Object.keys(record(components["registries"])).map((name) => name.replace(/^@/, "")),
    ];

    expect(kits.map((kit) => basename(text(kit, "path"))).toSorted()).toEqual(expected.toSorted());
  });

  it("should_describe_each_kit_with_its_source_license_and_changes", () => {
    for (const kit of kits) {
      const name = text(kit, "name");
      for (const key of REQUIRED) expect(text(kit, key), `${name} ${key}`).not.toBe("");
      expect(existsSync(join(ROOT, text(kit, "path"))), name).toBe(true);
      expect(LICENSES.has(text(kit, "license")), name).toBe(true);
      expect(text(kit, "fetched"), name).toMatch(DAY);
      expect(text(kit, "copyright"), name).toMatch(/^Copyright /);
      expect(text(kit, "changes").length, name).toBeGreaterThan(0);
      const pinned = text(kit, "commit") !== "" ? text(kit, "commit") : text(kit, "package");
      expect(pinned, name).not.toBe("");
      if (text(kit, "commit") !== "") expect(text(kit, "commit"), name).toMatch(SHORT_SHA);
    }
  });

  it("should_pin_a_kit_package_to_an_exact_version", () => {
    const dependencies = record(pkg["dependencies"]);
    for (const kit of kits.filter((entry) => text(entry, "package") !== "")) {
      expect(text(dependencies, text(kit, "package")), text(kit, "name")).toMatch(EXACT);
    }
  });

  it("should_ship_the_manifest_with_the_package", () => {
    expect(pkg["files"]).toContain("vendor.json");
  });
});
