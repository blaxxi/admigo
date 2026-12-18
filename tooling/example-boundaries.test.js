import { globSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SPECIFIER = /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']/g;
const PACKAGES = ["cli", "core", "ui"];

function publicEntries(name) {
  const manifest = JSON.parse(
    readFileSync(resolve(ROOT, "packages", name, "package.json"), "utf8"),
  );
  return Object.keys(manifest.exports).map((entry) =>
    entry === "." ? `@admigo/${name}` : `@admigo/${name}/${entry.slice(2)}`,
  );
}

const ALLOWED = new Set(PACKAGES.flatMap(publicEntries));

function sources() {
  return globSync("examples/*/admin/{src,scripts}/**/*.{ts,tsx}", { cwd: ROOT });
}

export function internalImports(file, text) {
  const found = [];
  for (const match of text.matchAll(SPECIFIER)) {
    const specifier = match[1];
    if (specifier.startsWith("@admigo/") && !ALLOWED.has(specifier)) found.push(specifier);
    if (specifier.startsWith(".")) {
      const target = relative(ROOT, resolve(ROOT, dirname(file), specifier));
      if (target.startsWith("packages/")) found.push(specifier);
    }
  }
  return found;
}

describe("example admins", () => {
  it("should_import_admigo_only_through_public_entries", () => {
    const files = sources();
    const offenders = files.flatMap((file) =>
      internalImports(file, readFileSync(resolve(ROOT, file), "utf8")).map(
        (specifier) => `${file}: ${specifier}`,
      ),
    );

    expect(files.length).toBeGreaterThan(0);
    expect(offenders).toEqual([]);
  });

  it("should_flag_deep_imports_into_a_package", () => {
    const text = [
      'import { RecordView } from "@admigo/ui/src/widgets/record-view";',
      'import { cn } from "../../../../../packages/ui/src/shared/lib";',
      'import { AdmigoApp } from "@admigo/ui";',
    ].join("\n");

    expect(internalImports("examples/demo/admin/src/app/main.tsx", text)).toEqual([
      "@admigo/ui/src/widgets/record-view",
      "../../../../../packages/ui/src/shared/lib",
    ]);
  });

  it("should_sign_in_only_in_development_when_every_demo_sets_its_flag", () => {
    const gate =
      /if \(import\.meta\.env\.DEV && import\.meta\.env\.VITE_\w+_AUTO_SIGN_IN === "true"\) \{\n\s+const \{ \w+ \} = await import\("\.\/automation-sign-in"\);/u;
    const admins = globSync("examples/*/admin", { cwd: ROOT });
    const ungated = admins.filter(
      (admin) =>
        !globSync(`${admin}/src/app/*.{ts,tsx}`, { cwd: ROOT }).some((file) =>
          gate.test(readFileSync(resolve(ROOT, file), "utf8")),
        ),
    );

    expect(admins.length).toBe(3);
    expect(ungated).toEqual([]);
  });

  it("should_prebundle_every_linked_entry_afresh_when_serving_every_demo", async () => {
    const files = globSync("examples/*/admin/vite.config.ts", { cwd: ROOT });
    const unbundled = [];
    for (const file of files) {
      const { default: config } = await import(resolve(ROOT, file));
      const deps = config.optimizeDeps ?? {};
      const imported = globSync(`${dirname(file)}/src/**/*.{ts,tsx}`, { cwd: ROOT }).flatMap(
        (source) =>
          [...readFileSync(resolve(ROOT, source), "utf8").matchAll(SPECIFIER)]
            .map((match) => match[1])
            .filter((specifier) => specifier.startsWith("@admigo/") && !specifier.endsWith(".css")),
      );
      const wanted = new Set([...imported, "@admigo/ui", "@admigo/core/primitives"]);
      const missing = [...wanted].filter((entry) => deps.include?.includes(entry) !== true);
      if (missing.length > 0 || deps.force !== true)
        unbundled.push(`${file}: ${missing.join(", ")}`);
    }

    expect(files.length).toBe(3);
    expect(unbundled).toEqual([]);
  });
});
