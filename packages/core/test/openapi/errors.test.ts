import { describe, expect, it } from "vitest";
import { presets } from "../../src/openapi/presets.js";
import { toAdminError } from "../../src/openapi/errors.js";
import { jsonResponse } from "../fake-fetch.js";

const HTTP_UNPROCESSABLE = 422;
const FORM_ERROR_SEPARATOR = "; ";

describe("toAdminError formError", () => {
  it("should_expose_message_as_form_error_when_laravel_body_has_errors", async () => {
    const res = jsonResponse(
      { message: "The given data was invalid.", errors: { name: ["Required"] } },
      HTTP_UNPROCESSABLE,
    );

    const error = await toAdminError(res);

    expect(error.formError).toBe("The given data was invalid.");
    expect(error.fieldErrors).toEqual({ name: ["Required"] });
  });

  it("should_leave_form_error_undefined_when_laravel_body_has_no_errors", async () => {
    const error = await toAdminError(
      jsonResponse({ message: "Unprocessable" }, HTTP_UNPROCESSABLE),
    );

    expect(error.formError).toBeUndefined();
  });

  it("should_leave_form_error_undefined_when_laravel_errors_are_empty", async () => {
    const error = await toAdminError(
      jsonResponse({ message: "Unprocessable", errors: {} }, HTTP_UNPROCESSABLE),
    );

    expect(error.formError).toBeUndefined();
  });

  it("should_expose_detail_as_form_error_when_rfc9457_body", async () => {
    const res = jsonResponse(
      { title: "Invalid", detail: "Check the form", errors: [{ pointer: "/name", detail: "Bad" }] },
      HTTP_UNPROCESSABLE,
    );

    const error = await toAdminError(res);

    expect(error.formError).toBe("Check the form");
    expect(error.fieldErrors).toEqual({ name: ["Bad"] });
  });

  it("should_expose_title_as_form_error_when_rfc9457_body_has_no_detail", async () => {
    const error = await toAdminError(jsonResponse({ title: "Invalid" }, HTTP_UNPROCESSABLE));

    expect(error.formError).toBe("Invalid");
  });

  it("should_join_pointerless_errors_when_json_api_body", async () => {
    const res = jsonResponse(
      {
        errors: [
          { source: { pointer: "/data/attributes/title" }, detail: "is required" },
          { detail: "Stock is locked" },
          { title: "Try later" },
        ],
      },
      HTTP_UNPROCESSABLE,
    );

    const error = await toAdminError(res, {
      entryPointerPaths: [["pointer"], ["source", "pointer"]],
      pointerPrefixes: [
        ["data", "attributes"],
        ["data", "relationships"],
      ],
    });

    expect(error.formError).toBe(["Stock is locked", "Try later"].join(FORM_ERROR_SEPARATOR));
    expect(error.fieldErrors).toEqual({ title: ["is required"] });
  });

  it.each([
    ["_global", presets.laravel.errors],
    ["non_field_errors", { formErrorKeys: ["non_field_errors"] }],
  ])("should_move_%s_array_to_form_error_when_declared", async (key, format) => {
    const res = jsonResponse(
      { errors: { [key]: ["First", "Second"], name: ["Required"] } },
      HTTP_UNPROCESSABLE,
    );

    const error = await toAdminError(res, format);

    expect(error.formError).toBe("First; Second");
    expect(error.fieldErrors).toEqual({ name: ["Required"] });
  });

  it("should_move_string_non_field_errors_to_form_error_when_present", async () => {
    const res = jsonResponse({ errors: { non_field_errors: "Broken" } }, HTTP_UNPROCESSABLE);

    const error = await toAdminError(res, { formErrorKeys: ["non_field_errors"] });

    expect(error.formError).toBe("Broken");
    expect(error.fieldErrors).toBeUndefined();
  });

  it("should_leave_form_error_undefined_when_body_is_not_json", async () => {
    const error = await toAdminError(new Response("{oops", { status: HTTP_UNPROCESSABLE }));

    expect(error.formError).toBeUndefined();
  });

  it("should_not_set_form_error_when_error_is_not_validation", async () => {
    const error = await toAdminError(jsonResponse({ title: "Gone", detail: "Missing" }, 404));

    expect(error.formError).toBeUndefined();
  });
});

describe("toAdminError nested field errors", () => {
  const HTTP_BAD_REQUEST = 400;

  it("should_flatten_to_dotted_keys_when_errors_are_nested_objects", async () => {
    const res = jsonResponse(
      { errors: { address: { city: ["Required"], geo: { lat: "Invalid" } }, name: ["Short"] } },
      HTTP_BAD_REQUEST,
    );

    const error = await toAdminError(res);

    expect(error.fieldErrors).toEqual({
      "address.city": ["Required"],
      "address.geo.lat": ["Invalid"],
      name: ["Short"],
    });
  });

  it("should_index_list_items_when_errors_are_nested_lists", async () => {
    const res = jsonResponse(
      { errors: { lines: [{}, { qty: ["Too low"] }], tags: ["Too many"] } },
      HTTP_UNPROCESSABLE,
    );

    const error = await toAdminError(res);

    expect(error.fieldErrors).toEqual({ "lines.1.qty": ["Too low"], tags: ["Too many"] });
  });

  it("should_set_form_error_when_400_has_field_errors_and_message", async () => {
    const res = jsonResponse({ message: "Bad input", errors: { name: ["Required"] } }, 400);

    const error = await toAdminError(res);

    expect(error.kind).toBe("validation");
    expect(error.formError).toBe("Bad input");
    expect(error.fieldErrors).toEqual({ name: ["Required"] });
  });
});

describe("toAdminError status kinds", () => {
  const HTTP_SESSION_EXPIRED = 419;
  const CSRF_MISMATCH = "CSRF token mismatch.";

  it("should_map_to_unauthorized_when_laravel_session_or_csrf_token_expired", async () => {
    const error = await toAdminError(
      jsonResponse({ message: CSRF_MISMATCH }, HTTP_SESSION_EXPIRED),
      presets.laravel.errors,
    );

    expect(error.kind).toBe("unauthorized");
    expect(error.status).toBe(HTTP_SESSION_EXPIRED);
    expect(error.message).toBe(CSRF_MISMATCH);
  });
});

describe("toAdminError code", () => {
  const HTTP_CONFLICT = 409;

  it("should_read_the_code_when_the_body_names_it_as_a_string_error", async () => {
    const error = await toAdminError(jsonResponse({ error: "already_queued" }, HTTP_CONFLICT));

    expect(error.kind).toBe("conflict");
    expect(error.code).toBe("already_queued");
  });

  it("should_prefer_a_code_key_over_a_nested_error_code", async () => {
    const error = await toAdminError(
      jsonResponse({ code: "stale", error: { code: "other" } }, HTTP_CONFLICT),
    );

    expect(error.code).toBe("stale");
  });

  it("should_read_a_nested_error_code", async () => {
    const error = await toAdminError(
      jsonResponse({ error: { code: "stale", message: "Changed" } }, HTTP_CONFLICT),
    );

    expect(error.code).toBe("stale");
  });

  it("should_read_the_code_from_configured_paths", async () => {
    const error = await toAdminError(
      jsonResponse({ meta: { reason: "imported_page" } }, HTTP_CONFLICT),
      { codePaths: [["meta", "reason"]] },
    );

    expect(error.code).toBe("imported_page");
  });

  it("should_keep_the_code_on_validation_errors", async () => {
    const error = await toAdminError(
      jsonResponse({ code: "too_many", errors: { name: ["Required"] } }, HTTP_UNPROCESSABLE),
    );

    expect(error.code).toBe("too_many");
  });

  it("should_leave_the_code_out_when_the_body_has_none", async () => {
    const error = await toAdminError(jsonResponse({ message: "Conflict" }, HTTP_CONFLICT));

    expect(Object.hasOwn(error, "code")).toBe(false);
  });
});
