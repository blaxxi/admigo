import { AdminError } from "../errors.js";
import { copyAdminError } from "./copy-admin-error.js";

export function notSent(error: unknown): AdminError {
  if (!(error instanceof AdminError)) {
    return new AdminError("server", "Request could not be prepared", {
      cause: error,
      delivery: "notSent",
    });
  }
  return error.delivery === undefined ? copyAdminError(error, { delivery: "notSent" }) : error;
}

export function beforeSending<T>(prepare: () => T): T {
  try {
    return prepare();
  } catch (error) {
    throw notSent(error);
  }
}
