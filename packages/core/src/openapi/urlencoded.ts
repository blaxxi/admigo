import { AdminError } from "../errors.js";
import { formEntries } from "./form-entries.js";
import type { FormEncoding } from "./mapping-types.js";

export function toUrlSearchParams(
  data: Record<string, unknown>,
  encoding?: FormEncoding,
): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of formEntries(data, encoding)) {
    if (value instanceof Blob) {
      throw new AdminError("server", `URL-encoded bodies cannot contain files: ${key}`);
    }
    params.append(key, value);
  }
  return params;
}
