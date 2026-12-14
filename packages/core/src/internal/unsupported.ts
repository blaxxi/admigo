import { AdminError } from "../errors.js";

export function unsupported(message: string): never {
  throw new AdminError("unsupported", message, { delivery: "notSent" });
}
