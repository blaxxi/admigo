import type { z } from "zod";
import { isRecord } from "../primitives/value.js";
import { AdminError } from "../errors.js";
import { configOverridesSchema, generatedConfigSchema } from "./schema.js";
import type { ConfigOverrides, GeneratedConfig } from "./types.js";

function parseWith<T>(schema: z.ZodType<T>, input: unknown, label: string): T {
  if (isRecord(input) && isRecord(input["dataSource"])) {
    const source = input["dataSource"];
    const legacy = ["mapping", "validateOnly"].filter((key) => Object.hasOwn(source, key));
    if (legacy.length > 0)
      throw new AdminError(
        "server",
        `Move dataSource.${legacy.join(" and dataSource.")} to RestAdapterOptions (the second argument of createRestAdapter)`,
      );
  }
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const detail = result.error.issues
    .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
    .join("; ");
  throw new AdminError("server", `Invalid ${label}: ${detail}`, { cause: result.error });
}

export function parseGeneratedConfig(input: unknown): GeneratedConfig {
  return parseWith(generatedConfigSchema, input, "admin.generated config");
}

export function parseConfigOverrides(input: unknown): ConfigOverrides {
  return parseWith(configOverridesSchema, input, "admin config overrides");
}
