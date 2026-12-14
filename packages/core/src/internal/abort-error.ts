import { AdminError } from "../errors.js";
import type { AdminErrorDelivery } from "../errors.js";

export function abortError(signal: AbortSignal, delivery?: AdminErrorDelivery): AdminError {
  return new AdminError("network", "Request aborted", {
    cause: signal.reason,
    ...(delivery !== undefined && { delivery }),
  });
}

export function abortRejection(): DOMException {
  return new DOMException("The operation was aborted.", "AbortError");
}
