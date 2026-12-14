import { describe, expect, it } from "vitest";
import { AdminError } from "../../src/errors.js";
import { createRestAdapter, introspectOpenApi } from "../../src/openapi/index.js";
import { presets } from "../../src/openapi/presets.js";
import { resolveMapping } from "../../src/openapi/mapping.js";
import { toAdminError } from "../../src/openapi/errors.js";
import type { RestQueryMapping } from "../../src/openapi/index.js";
import { fakeFetch, jsonResponse } from "../fake-fetch.js";
import type { Route } from "../fake-fetch.js";
import { makeResource, restConfig } from "../factories.js";

const BASE = "https://api.test";
const PRODUCT_URL = `${BASE}/products/7`;
const OVERRIDE_HEADER = "X-HTTP-Method-Override";
const SESSION_EXPIRED = 419;
const UNPROCESSABLE = 422;
const products = makeResource();
const photo = new File(["png"], "photo.png", { type: "image/png" });

function adapterFor(mapping: RestQueryMapping, routes: Record<string, Route>) {
  const fake = fakeFetch(routes);
  const adapter = createRestAdapter(restConfig(), { mapping, fetch: fake.fetch });
  return { adapter, requests: fake.requests };
}

function captureForm(captured: { form?: FormData }): Route {
  return async (req) => {
    captured.form = await req.formData();
    return jsonResponse({ id: 7 });
  };
}

describe("method override settings", () => {
  it("should_send_the_method_in_a_header_when_the_override_names_a_header", async () => {
    const mapping: RestQueryMapping = {
      ...presets.generic,
      writes: { multipartUpdate: "methodOverride", methodOverride: { header: OVERRIDE_HEADER } },
    };
    const captured: { form?: FormData } = {};
    const { adapter, requests } = adapterFor(mapping, {
      [`POST ${PRODUCT_URL}`]: captureForm(captured),
    });

    await adapter.update(products, 7, { photo });

    expect(requests[0]?.headers.get(OVERRIDE_HEADER)).toBe("PUT");
    expect([...(captured.form?.keys() ?? [])]).toEqual(["photo"]);
  });

  it("should_use_the_configured_field_when_the_override_names_a_field", async () => {
    const mapping: RestQueryMapping = {
      ...presets.generic,
      writes: { multipartUpdate: "methodOverride", methodOverride: { field: "_verb" } },
    };
    const captured: { form?: FormData } = {};
    const { adapter } = adapterFor(mapping, { [`POST ${PRODUCT_URL}`]: captureForm(captured) });

    await adapter.update(products, 7, { photo });

    expect(captured.form?.get("_verb")).toBe("PUT");
    expect(captured.form?.has("_method")).toBe(false);
  });

  it("should_reject_a_method_override_without_field_or_header", () => {
    const invalid = {
      ...presets.generic,
      writes: { multipartUpdate: "methodOverride", methodOverride: {} },
    };

    expect(() => resolveMapping(invalid)).toThrow(AdminError);
  });
});

describe("form encoding settings", () => {
  it("should_encode_booleans_null_and_nesting_as_configured", async () => {
    const mapping: RestQueryMapping = {
      ...presets.generic,
      writes: {
        form: {
          trueValue: "true",
          falseValue: "false",
          nullValue: "null",
          nestedKey: "{parent}.{key}",
        },
      },
    };
    const captured: { form?: FormData } = {};
    const { adapter } = adapterFor(mapping, { [`PUT ${PRODUCT_URL}`]: captureForm(captured) });

    await adapter.update(products, 7, {
      photo,
      active: true,
      hidden: false,
      note: null,
      meta: { a: 1 },
    });

    expect(captured.form?.get("active")).toBe("true");
    expect(captured.form?.get("hidden")).toBe("false");
    expect(captured.form?.get("note")).toBe("null");
    expect(captured.form?.get("meta.a")).toBe("1");
  });

  it("should_reject_a_nested_key_without_placeholders", () => {
    const form = { trueValue: "1", falseValue: "0", nullValue: "", nestedKey: "{parent}" };

    expect(() => resolveMapping({ ...presets.generic, writes: { form } })).toThrow(/nestedKey/);
  });
});

describe("error format settings", () => {
  const violations = {
    errorsKey: "violations",
    entryFieldKeys: ["propertyPath"],
    entryMessageKeys: ["message"],
  };

  it("should_read_field_errors_from_the_configured_container", async () => {
    const res = jsonResponse(
      { violations: [{ propertyPath: "title", message: "Too short" }] },
      UNPROCESSABLE,
    );

    const error = await toAdminError(res, violations);

    expect(error.fieldErrors).toEqual({ title: ["Too short"] });
  });

  it("should_treat_419_as_a_server_error_when_the_format_does_not_declare_it", async () => {
    const error = await toAdminError(jsonResponse({}, SESSION_EXPIRED), { statusKinds: {} });

    expect(error.kind).toBe("server");
  });

  it("should_use_the_mapping_error_format_in_the_adapter", async () => {
    const mapping: RestQueryMapping = { ...presets.generic, errors: violations };
    const { adapter } = adapterFor(mapping, {
      [`GET ${PRODUCT_URL}`]: () =>
        jsonResponse({ violations: [{ propertyPath: "title", message: "Bad" }] }, UNPROCESSABLE),
    });

    const error: unknown = await adapter.get(products, 7).catch((e: unknown) => e);

    expect(error).toMatchObject({ kind: "validation", fieldErrors: { title: ["Bad"] } });
  });
});

describe("envelope settings", () => {
  it("should_unwrap_items_from_the_configured_envelope", async () => {
    const mapping: RestQueryMapping = {
      ...presets.generic,
      response: { ...presets.generic.response, itemEnvelope: { key: "result", siblings: [] } },
    };
    const { adapter } = adapterFor(mapping, {
      [`GET ${PRODUCT_URL}`]: () => jsonResponse({ result: { id: 7 } }),
    });

    expect(await adapter.get(products, 7)).toEqual({ id: 7 });
  });

  it("should_unwrap_spec_schemas_from_the_configured_envelope_key", () => {
    const item = {
      type: "object",
      properties: { id: { type: "integer" }, name: { type: "string" } },
    };
    const wrapped = (schema: unknown) => ({
      responses: {
        "200": {
          description: "OK",
          content: {
            "application/json": { schema: { type: "object", properties: { result: schema } } },
          },
        },
      },
    });
    const spec = {
      openapi: "3.1.0",
      paths: {
        "/widgets": { get: wrapped({ type: "array", items: item }) },
        "/widgets/{id}": { get: wrapped(item) },
      },
    };

    const config = introspectOpenApi(spec, { specUrl: BASE, baseUrl: BASE, envelopeKey: "result" });

    expect(config.resources[0]?.fields.map((f) => f.name)).toEqual(["id", "name"]);
  });
});

describe("neutral defaults and backend presets", () => {
  const CSRF_MISMATCH = "CSRF token mismatch.";
  const jsonApiBody = {
    errors: [{ source: { pointer: "/data/attributes/title" }, detail: "is required" }],
  };

  it("should_report_419_as_a_server_error_when_no_preset_declares_it", async () => {
    const error = await toAdminError(jsonResponse({ message: CSRF_MISMATCH }, SESSION_EXPIRED));

    expect(error.kind).toBe("server");
  });

  it("should_report_419_as_unauthorized_with_the_laravel_preset", async () => {
    const res = jsonResponse({ message: CSRF_MISMATCH }, SESSION_EXPIRED);

    const error = await toAdminError(res, presets.laravel.errors);

    expect(error.kind).toBe("unauthorized");
  });

  it.each(["_global", "non_field_errors"])(
    "should_keep_%s_as_a_field_error_when_no_preset_declares_it",
    async (key) => {
      const res = jsonResponse({ errors: { [key]: ["Broken"] } }, UNPROCESSABLE);

      const error = await toAdminError(res);

      expect(error.fieldErrors).toEqual({ [key]: ["Broken"] });
      expect(error.formError).toBeUndefined();
    },
  );

  it("should_move_global_errors_to_the_form_error_with_the_laravel_preset", async () => {
    const res = jsonResponse(
      { errors: { _global: ["Broken"], name: ["Required"] } },
      UNPROCESSABLE,
    );

    const error = await toAdminError(res, presets.laravel.errors);

    expect(error.formError).toBe("Broken");
    expect(error.fieldErrors).toEqual({ name: ["Required"] });
  });

  it("should_move_non_field_errors_to_the_form_error_when_opted_in", async () => {
    const drf = { formErrorKeys: ["non_field_errors"] };
    const res = jsonResponse({ errors: { non_field_errors: ["Broken"] } }, UNPROCESSABLE);

    const error = await toAdminError(res, drf);

    expect(error.formError).toBe("Broken");
    expect(error.fieldErrors).toBeUndefined();
  });

  it("should_ignore_json_api_source_pointers_when_no_preset_declares_them", async () => {
    const error = await toAdminError(jsonResponse(jsonApiBody, UNPROCESSABLE));

    expect(error.fieldErrors).toBeUndefined();
  });

  it("should_read_json_api_source_pointers_when_error_mapping_declares_them", async () => {
    const res = jsonResponse(jsonApiBody, UNPROCESSABLE);

    const error = await toAdminError(res, {
      entryPointerPaths: [["pointer"], ["source", "pointer"]],
      pointerPrefixes: [
        ["data", "attributes"],
        ["data", "relationships"],
      ],
    });

    expect(error.fieldErrors).toEqual({ title: ["is required"] });
  });

  it("should_merge_a_partial_error_format_over_the_default", () => {
    const mapping = resolveMapping({ ...presets.generic, errors: { errorsKey: "violations" } });

    expect(mapping.errors).toEqual({ errorsKey: "violations" });
  });

  it("should_reject_a_method_override_update_without_a_field_or_header", () => {
    const invalid = { ...presets.generic, writes: { multipartUpdate: "methodOverride" } };

    expect(() => resolveMapping(invalid)).toThrow(AdminError);
  });
});

it("should_keep_data_fields_when_no_item_envelope_is_configured", async () => {
  const row = { data: { id: 7 }, meta: { label: "Record metadata" } };
  const { adapter } = adapterFor(presets.generic, {
    [`GET ${PRODUCT_URL}`]: () => jsonResponse(row),
  });
  expect(await adapter.get(products, 7)).toEqual(row);
});

it("should_encode_neutral_form_values_when_no_form_convention_is_configured", async () => {
  const captured: { form?: FormData } = {};
  const { adapter } = adapterFor(presets.generic, {
    [`PUT ${PRODUCT_URL}`]: captureForm(captured),
  });
  await adapter.update(products, 7, {
    photo,
    active: true,
    hidden: false,
    note: null,
    meta: { a: 1 },
  });
  expect(Object.fromEntries(captured.form?.entries() ?? [])).toMatchObject({
    active: "true",
    hidden: "false",
    note: "null",
    "meta.a": "1",
  });
});
