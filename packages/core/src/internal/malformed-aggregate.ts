import { AdminError } from "../errors.js";

export function malformedAggregate(detail: string): AdminError {
  return new AdminError("server", `Aggregate response is malformed: ${detail}`, {
    delivery: "answered",
  });
}
