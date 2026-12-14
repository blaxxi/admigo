import { AdminError } from "../errors.js";

export function notFound(message: string): AdminError {
  return new AdminError("notFound", message, { delivery: "notSent" });
}
