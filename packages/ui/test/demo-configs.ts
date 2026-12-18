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

function withoutProvenance(generated: unknown): unknown {
  if (!isGenerated(generated)) return generated;
  return {
    ...generated,
    resources: generated.resources.map((resource) =>
      Object.fromEntries(Object.entries(resource).filter(([key]) => key !== "source")),
    ),
  };
}

export async function demoDefs(admin: string): Promise<readonly ResourceDef[]> {
  const base = new URL(`${EXAMPLES}${admin}/src/`, import.meta.url);
  const generated = withoutProvenance(
    Reflect.get(await import(new URL("admin.generated.ts", base).href), "generated"),
  );
  const overrides: unknown = Reflect.get(
    await import(new URL("admin.config.ts", base).href),
    "overrides",
  );
  if (!isGenerated(generated) || !isOverrides(overrides)) throw new Error(`No config in ${admin}.`);
  return resolveConfig(generated, overrides).resources;
}
