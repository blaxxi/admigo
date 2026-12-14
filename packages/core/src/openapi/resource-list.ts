import { isPromise } from "es-toolkit";
import { z } from "zod";

const pageSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("offset"), page: z.int().positive(), perPage: z.int().positive() }),
  z.object({ kind: z.literal("cursor"), first: z.int().positive(), after: z.string().optional() }),
]);

const listSchema = z.object({
  items: z.array(z.unknown()),
  total: z.int().nonnegative().optional(),
  nextCursor: z.string().optional(),
  pagination: z
    .object({
      next: pageSchema.optional(),
      prev: pageSchema.optional(),
      last: pageSchema.optional(),
    })
    .optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
});

export function parseResourceList(value: unknown): z.infer<typeof listSchema> {
  if (isPromise(value)) {
    void value.catch(() => undefined);
    throw new Error("Resource list hooks must be synchronous");
  }
  return listSchema.parse(value);
}
