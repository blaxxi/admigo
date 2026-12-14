import { getProperty, parsePath } from "dot-prop";
import { z } from "zod";
import { AdminError } from "../errors.js";

function isPropertyPath(path: string): boolean {
  try {
    parsePath(path);
    return true;
  } catch {
    return false;
  }
}

export const propertyPathSchema = z
  .string()
  .min(1)
  .refine(isPropertyPath, "Must be a property path such as data.items, items[0] or a\\.b");

export function readProperty(value: unknown, path: string): unknown {
  if (!isPropertyPath(path)) throw new AdminError("server", `Invalid property path "${path}"`);
  return getProperty(value, path);
}
