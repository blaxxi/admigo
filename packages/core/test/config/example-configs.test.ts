import { describe, expect, it } from "vitest";
import { resolveConfig } from "../../src/config/resolve.js";
import { validateConfig } from "../../src/config/validate/index.js";
import { isRecord } from "../../src/primitives/value.js";
import type { ConfigOverrides, GeneratedConfig } from "../../src/index.js";

const EXAMPLES = new URL("../../../../examples/", import.meta.url);

async function exampleModule(admin: string, file: string): Promise<Record<string, unknown>> {
  const module: unknown = await import(new URL(`${admin}/admin/src/${file}`, EXAMPLES).href);
  if (!isRecord(module)) throw new Error(`Missing ${admin} ${file}`);
  return module;
}

function isGenerated(value: unknown): value is GeneratedConfig {
  return isRecord(value) && Array.isArray(value["resources"]);
}

function isOverrides(value: unknown): value is ConfigOverrides {
  return isRecord(value);
}

function withoutProvenance(generated: unknown): unknown {
  if (!isRecord(generated) || !Array.isArray(generated["resources"])) return generated;
  return {
    ...generated,
    resources: generated["resources"].map((entry: unknown) =>
      isRecord(entry)
        ? Object.fromEntries(Object.entries(entry).filter(([key]) => key !== "source"))
        : entry,
    ),
  };
}

async function exampleConfig(admin: string) {
  const generated = withoutProvenance(
    (await exampleModule(admin, "admin.generated.ts"))["generated"],
  );
  const own = (await exampleModule(admin, "admin.config.ts"))["overrides"];
  if (!isGenerated(generated) || !isOverrides(own)) throw new Error(`No config in ${admin}`);
  return resolveConfig(generated, own);
}

describe("Example admin configs", () => {
  it.each(["lumen-store", "teamflow", "fleetwatch"])(
    "should_validate_without_issues_when_%s_config_is_resolved",
    async (admin) => {
      const config = await exampleConfig(admin);

      expect(config.resources.length).toBeGreaterThan(0);
      expect(validateConfig(config)).toEqual([]);
    },
  );

  it("should_accept_union_part_columns_when_lumen_orders_list_them", async () => {
    const config = await exampleConfig("lumen-store");

    expect(
      config.resources.find((resource) => resource.name === "orders")?.views?.[0]?.columns,
    ).toContain("payment.due_on");
  });
});
