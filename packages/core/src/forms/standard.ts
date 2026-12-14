import type { z } from "zod";
import type { StandardSchema } from "./types.js";

const VENDOR = "admigo";

export function toStandardSchema<Output>(
  schema: z.ZodType<Output>,
  messages: z.core.$ZodErrorMap | undefined,
): StandardSchema<Output> {
  return {
    "~standard": {
      version: 1,
      vendor: VENDOR,
      validate(value) {
        const result = schema.safeParse(value, { error: messages });
        if (result.success) return { value: result.data };
        return { issues: result.error.issues.map(({ message, path }) => ({ message, path })) };
      },
    },
  };
}
