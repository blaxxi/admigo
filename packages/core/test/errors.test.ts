import { describe, expect, it } from "vitest";
import { AdminError } from "../src/errors.js";

describe("AdminError", () => {
  it("should_expose_field_errors_when_validation_error_created", () => {
    const status = 422;
    const message = "Invalid";
    const fieldErrors = { email: ["Taken"] };

    const error = new AdminError("validation", message, { status, fieldErrors });

    expect(error).toBeInstanceOf(Error);
    expect(error.kind).toBe("validation");
    expect(error.status).toBe(status);
    expect(error.message).toBe(message);
    expect(error.fieldErrors?.email?.[0]).toBe("Taken");
  });

  it("should_preserve_cause_when_cause_given", () => {
    const cause = new Error("boom");

    const error = new AdminError("server", "Failed", { cause });

    expect(error.cause).toBe(cause);
    expect(error.name).toBe("AdminError");
  });

  it("should_leave_optional_properties_absent_when_options_omitted", () => {
    const message = "Failed";

    const error = new AdminError("server", message);

    expect(error.message).toBe(message);
    expect(Object.hasOwn(error, "status")).toBe(false);
    expect(Object.hasOwn(error, "fieldErrors")).toBe(false);
    expect(Object.hasOwn(error, "cause")).toBe(false);
    expect(Object.hasOwn(error, "code")).toBe(false);
  });

  it("should_expose_the_server_code_when_given", () => {
    const error = new AdminError("conflict", "Already queued", { code: "already_queued" });

    expect(error.code).toBe("already_queued");
  });
});
