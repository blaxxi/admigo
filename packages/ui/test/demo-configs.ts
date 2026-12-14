import { resolveConfig } from "@admigo/core";
import type { ConfigOverrides, GeneratedConfig, ResourceDef } from "@admigo/core";

const EXAMPLES = "../../../examples/";

export const DEMO_ADMINS = ["lumen-store/admin", "teamflow/admin", "fleetwatch/admin"] as const;

function isGenerated(value: unknown): value is GeneratedConfig {
  return (
    typeof value === "object" && value !== null && Array.isArray(Reflect.get(value, "resources"))
  );
}

function isOverrides(value: unknown): value is ConfigOverrides {
  return typeof value === "object" && value !== null;
}

export async function demoDefs(admin: string): Promise<readonly ResourceDef[]> {
  const base = new URL(`${EXAMPLES}${admin}/src/`, import.meta.url);
  const exported: unknown = Reflect.get(
    await import(new URL("admin.generated.ts", base).href),
    "generated",
  );
  const generated: unknown = isGenerated(exported)
    ? exported
    : typeof exported === "object" && exported !== null
      ? Reflect.get(exported, "config")
      : undefined;
  const overrides: unknown = Reflect.get(
    await import(new URL("admin.config.ts", base).href),
    "overrides",
  );
  if (!isGenerated(generated) || !isOverrides(overrides)) throw new Error(`No config in ${admin}.`);
  return resolveConfig(generated, overrides).resources;
}
