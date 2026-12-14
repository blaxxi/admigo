import { readFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";

vi.mock("@admigo/ui", () => {
  const exports = new Map<PropertyKey, unknown>([["defineKind", (kind: unknown) => kind]]);
  return new Proxy(
    {},
    {
      has: () => true,
      get: (_target, name) => (name === "then" ? undefined : (exports.get(name) ?? (() => null))),
    },
  );
});
const APP = new URL("../../../examples/lumen-store/admin/src/app/", import.meta.url);

async function settingsModule(): Promise<Record<string, unknown>> {
  const module: unknown = await import(new URL("settings.ts", APP).href);
  if (typeof module !== "object" || module === null) throw new Error("No Lumen settings module.");
  return { ...module };
}

describe("Lumen settings module", () => {
  it("should_export_app_settings_without_a_document_when_imported", async () => {
    const { settings } = await settingsModule();

    expect(typeof document).toBe("undefined");
    expect(settings).toMatchObject({
      brand: { name: "Lumen Store" },
      document: { suffix: true },
      display: { attention: { orders: "pending" } },
    });
    expect(Object.keys(settings ?? {}).toSorted()).toEqual([
      "brand",
      "display",
      "document",
      "home",
      "i18n",
      "kinds",
      "layout",
      "pages",
    ]);
  });

  it("should_export_role_labels_when_imported", async () => {
    const { ROLE_LABELS } = await settingsModule();

    expect(ROLE_LABELS).toEqual({ admin: "Admin", manager: "Manager", support: "Support" });
  });

  it("should_render_the_app_from_the_settings_module_when_reading_main", async () => {
    const main = await readFile(new URL("main.tsx", APP), "utf8");
    const session = await readFile(new URL("session.ts", APP), "utf8");

    expect(main).toContain('from "./settings"');
    expect(main).toContain("{...settings}");
    expect(session).toContain('from "./settings"');
  });
});
