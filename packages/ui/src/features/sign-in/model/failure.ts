import { AdminError } from "@admigo/core";
import type { SignInOption } from "@/shared/auth";

export type SignInFailure =
  | "invalid"
  | "invalidUsername"
  | "invalidKey"
  | "locked"
  | "throttled"
  | "network"
  | "popup"
  | "unknown";

const LOCKED = 423;
const THROTTLED = 429;

function invalidFor(method: SignInOption): SignInFailure {
  if (method.kind === "apiKey") return "invalidKey";
  if (method.kind === "password" && method.identifier === "username") return "invalidUsername";
  return "invalid";
}

export function signInFailure(error: unknown, method: SignInOption): SignInFailure {
  if (!(error instanceof AdminError)) return "unknown";
  if (error.status === THROTTLED) return "throttled";
  if (error.status === LOCKED) return "locked";
  switch (error.kind) {
    case "network":
      return "network";
    case "unsupported":
      return method.kind === "redirect" ? "popup" : "unknown";
    case "unauthorized":
    case "validation":
      return invalidFor(method);
    default:
      return "unknown";
  }
}
