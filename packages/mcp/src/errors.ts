import { InstallerError } from "@admigo/cli/operations";

export function safeError(error: unknown) {
  if (error instanceof InstallerError) return { code: error.code, message: error.safeMessage };
  return {
    code: "operation_failed",
    message:
      "The operation failed. Check the local source, app configuration and input options. No error details or source values are included.",
  };
}
