import { describe, expect, it } from "vitest";
import { AdminError } from "../../src/errors.js";
import { createRestAdapter, presets } from "../../src/openapi/index.js";
import type { RestAdapterOptions } from "../../src/openapi/index.js";
import { hasBinary, toFormData } from "../../src/openapi/multipart.js";
import { fakeFetch, jsonResponse } from "../fake-fetch.js";
import type { Route } from "../fake-fetch.js";
import { makeOperation, makeResource, restConfig } from "../factories.js";

const BASE = "https://api.test";
const GENERIC = "generic";
const LARAVEL = "laravel";
const PRODUCTS = `${BASE}/api/products`;
const PRODUCT_URL = `${PRODUCTS}/7`;
const PRODUCT_ID = 7;
const JSON_CONTENT_TYPE = "application/json";
const MULTIPART_CONTENT_TYPE = "multipart/form-data";
const PHOTO_NAME = "photo.png";
const BARE_BLOB_FILENAME = "blob";
const ISO_DATE = "2026-11-08T10:00:00.000Z";

const products = makeResource({ path: "/api/products" });
const photo = new File(["png"], PHOTO_NAME, { type: "image/png" });

interface AdapterSetup extends RestAdapterOptions {
  readonly mapping?: string;
}

function adapterFor(
  routes: Record<string, Route>,
  { mapping = GENERIC, ...opts }: AdapterSetup = {},
) {
  const fake = fakeFetch(routes);
  const adapter = createRestAdapter(restConfig(), { mapping, fetch: fake.fetch, ...opts });
  return { adapter, requests: fake.requests };
}

function fileAt(form: FormData | undefined, key: string): File {
  const value = form?.get(key);
  if (!(value instanceof File)) throw new Error(`expected a file at ${key}`);
  return value;
}

function captureForm(captured: { form?: FormData }): Route {
  return async (req) => {
    captured.form = await req.formData();
    return jsonResponse({ id: PRODUCT_ID });
  };
}

describe("hasBinary", () => {
  it.each([
    ["a file", { photo }],
    ["a bare blob", { photo: new Blob(["x"]) }],
    ["a file nested in an object", { meta: { cover: photo } }],
    ["a file inside an array", { gallery: [photo] }],
    ["a file inside an array of objects", { rows: [{ file: photo }] }],
  ])("should_return_true_when_data_has_%s", (_label, data) => {
    expect(hasBinary(data)).toBe(true);
  });

  it.each([
    ["scalars only", { name: "x", count: 1, flag: true, none: null }],
    ["a date", { at: new Date() }],
    ["empty data", {}],
  ])("should_return_false_when_data_has_%s", (_label, data) => {
    expect(hasBinary(data)).toBe(false);
  });

  it("should_return_false_when_data_is_cyclic_without_binary", () => {
    const data: Record<string, unknown> = {};
    data["self"] = data;

    expect(hasBinary(data)).toBe(false);
  });
});

describe("toFormData", () => {
  it("should_bracket_encode_keys_when_data_is_nested", () => {
    const data = { name: "Desk", address: { city: "Oslo", geo: { lat: 59 } }, tags: ["a", "b"] };

    const form = toFormData(data, presets.laravel.writes?.form);

    expect(form.get("name")).toBe("Desk");
    expect(form.get("address[city]")).toBe("Oslo");
    expect(form.get("address[geo][lat]")).toBe("59");
    expect(form.get("tags[0]")).toBe("a");
    expect(form.get("tags[1]")).toBe("b");
  });

  it("should_append_each_file_under_indexed_key_when_array_of_files", () => {
    const second = new File(["jpg"], "second.jpg");

    const form = toFormData({ gallery: [photo, second] }, presets.laravel.writes?.form);

    expect(fileAt(form, "gallery[0]").name).toBe(PHOTO_NAME);
    expect(fileAt(form, "gallery[1]").name).toBe("second.jpg");
  });

  it("should_name_blob_when_bare_blob_given", () => {
    const form = toFormData({ attachment: new Blob(["x"]) }, presets.laravel.writes?.form);

    expect(fileAt(form, "attachment").name).toBe(BARE_BLOB_FILENAME);
  });

  it("should_encode_booleans_as_one_and_zero_when_given", () => {
    const form = toFormData({ yes: true, no: false }, presets.laravel.writes?.form);

    expect(form.get("yes")).toBe("1");
    expect(form.get("no")).toBe("0");
  });

  it("should_encode_null_as_empty_string_when_given", () => {
    expect(toFormData({ note: null }, presets.laravel.writes?.form).get("note")).toBe("");
  });

  it("should_skip_key_when_value_is_undefined", () => {
    expect(toFormData({ note: undefined }, presets.laravel.writes?.form).has("note")).toBe(false);
  });

  it("should_encode_date_as_iso_string_when_given", () => {
    expect(toFormData({ at: new Date(ISO_DATE) }, presets.laravel.writes?.form).get("at")).toBe(
      ISO_DATE,
    );
  });

  it("should_encode_numbers_as_strings_when_given", () => {
    expect(toFormData({ price: 12.5 }, presets.laravel.writes?.form).get("price")).toBe("12.5");
  });

  it("should_send_empty_value_when_list_or_object_is_empty", () => {
    const form = toFormData({ tags: [], meta: {} }, presets.laravel.writes?.form);

    expect(form.getAll("tags")).toEqual([""]);
    expect(form.getAll("meta")).toEqual([""]);
  });

  it("should_throw_admin_error_when_date_is_invalid", () => {
    const act = () => toFormData({ at: new Date(Number.NaN) }, presets.laravel.writes?.form);

    expect(act).toThrow(AdminError);
    expect(act).toThrow("Form field at must be a valid date");
  });

  it("should_throw_when_data_is_cyclic", () => {
    const data: Record<string, unknown> = {};
    data["self"] = data;

    expect(() => toFormData(data, presets.laravel.writes?.form)).toThrow(/circular/);
  });
});

describe("multipart writes", () => {
  it("should_send_form_data_when_create_data_has_file", async () => {
    const captured: { form?: FormData } = {};
    const { adapter, requests } = adapterFor({ [`POST ${PRODUCTS}`]: captureForm(captured) });

    await adapter.create(products, { name: "Desk", photo });

    expect(requests[0]?.headers.get("Content-Type")).toContain(MULTIPART_CONTENT_TYPE);
    expect(captured.form?.get("name")).toBe("Desk");
    expect(fileAt(captured.form, "photo").name).toBe(PHOTO_NAME);
  });

  it("should_throw_admin_error_before_request_when_body_with_file_is_cyclic", async () => {
    const { adapter, requests } = adapterFor({});
    const data: Record<string, unknown> = { photo };
    data["self"] = data;

    await expect(adapter.create(products, data)).rejects.toThrow(AdminError);
    expect(requests).toHaveLength(0);
  });

  it("should_send_json_when_no_binary", async () => {
    const { adapter, requests } = adapterFor({
      [`POST ${PRODUCTS}`]: () => jsonResponse({ id: PRODUCT_ID }),
    });

    await adapter.create(products, { name: "Desk" });

    expect(requests[0]?.headers.get("Content-Type")).toBe(JSON_CONTENT_TYPE);
    expect(requests[0]?.body).toBe('{"name":"Desk"}');
  });

  it("should_drop_caller_content_type_when_body_is_form_data", async () => {
    const { adapter, requests } = adapterFor(
      { [`POST ${PRODUCTS}`]: () => jsonResponse({ id: PRODUCT_ID }) },
      { headers: () => ({ "Content-Type": JSON_CONTENT_TYPE }) },
    );

    await adapter.create(products, { photo });

    expect(requests[0]?.headers.get("Content-Type")).toContain(MULTIPART_CONTENT_TYPE);
  });

  it("should_post_with_method_override_when_laravel_multipart_update", async () => {
    const captured: { form?: FormData } = {};
    const { adapter, requests } = adapterFor(
      { [`POST ${PRODUCT_URL}`]: captureForm(captured) },
      { mapping: LARAVEL },
    );

    await adapter.update(products, PRODUCT_ID, { name: "Desk", photo });

    expect(requests.map((r) => r.method)).toEqual(["POST"]);
    expect(captured.form?.get("_method")).toBe("PUT");
    expect(captured.form?.get("name")).toBe("Desk");
  });

  it("should_put_form_data_when_generic_multipart_update", async () => {
    const captured: { form?: FormData } = {};
    const { adapter, requests } = adapterFor({ [`PUT ${PRODUCT_URL}`]: captureForm(captured) });

    await adapter.update(products, PRODUCT_ID, { photo });

    expect(requests[0]?.headers.get("Content-Type")).toContain(MULTIPART_CONTENT_TYPE);
    expect(captured.form?.has("_method")).toBe(false);
  });

  it("should_put_json_when_laravel_update_has_no_binary", async () => {
    const { adapter, requests } = adapterFor(
      { [`PUT ${PRODUCT_URL}`]: () => jsonResponse({ id: PRODUCT_ID }) },
      { mapping: LARAVEL },
    );

    await adapter.update(products, PRODUCT_ID, { name: "Desk" });

    expect(requests[0]?.headers.get("Content-Type")).toBe(JSON_CONTENT_TYPE);
  });

  it.each(["put", "patch"] as const)(
    "should_override_method_when_laravel_invokes_multipart_%s",
    async (method) => {
      const captured: { form?: FormData } = {};
      const { adapter, requests } = adapterFor(
        { [`POST ${PRODUCT_URL}`]: captureForm(captured) },
        { mapping: LARAVEL },
      );
      const op = makeOperation({ method, path: "/api/products/{id}" });

      await adapter.invoke(op, { path: { id: PRODUCT_ID }, body: { photo } });

      expect(requests.map((r) => r.method)).toEqual(["POST"]);
      expect(captured.form?.get("_method")).toBe(method.toUpperCase());
    },
  );

  it("should_send_original_method_when_generic_invokes_multipart_patch", async () => {
    const captured: { form?: FormData } = {};
    const { adapter, requests } = adapterFor({ [`PATCH ${PRODUCT_URL}`]: captureForm(captured) });
    const op = makeOperation({ method: "patch", path: "/api/products/{id}" });

    await adapter.invoke(op, { path: { id: PRODUCT_ID }, body: { photo } });

    expect(requests[0]?.headers.get("Content-Type")).toContain(MULTIPART_CONTENT_TYPE);
    expect(captured.form?.has("_method")).toBe(false);
  });

  it("should_keep_post_without_override_field_when_laravel_invokes_multipart_post", async () => {
    const captured: { form?: FormData } = {};
    const { adapter } = adapterFor(
      { [`POST ${PRODUCTS}`]: captureForm(captured) },
      { mapping: LARAVEL },
    );
    const op = makeOperation({ method: "post", path: "/api/products" });

    await adapter.invoke(op, { body: { photo } });

    expect(captured.form?.has("_method")).toBe(false);
  });
});
