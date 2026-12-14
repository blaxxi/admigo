import { AdminError } from "../errors.js";

export function unsupported(method: string, resource: string): AdminError {
  return new AdminError(
    "unsupported",
    `${method} on "${resource}" is not supported by the adapter`,
    {
      delivery: "notSent",
    },
  );
}
