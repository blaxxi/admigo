import { describe, expect, it, vi } from "vitest";
import { createRestAdapter } from "../../src/openapi/index.js";
import { presets } from "../../src/openapi/presets.js";
import type { RestQueryMapping, RestValidateOnly } from "../../src/openapi/index.js";
import { fakeFetch, jsonResponse } from "../fake-fetch.js";
import type { Route } from "../fake-fetch.js";
import { makeField, makeOperation, makeResource, restConfig } from "../factories.js";

const BASE = "https://api.test";
const COLLECTION_URL = `${BASE}/api/products`;
const RECORD_ID = 7;
const MEMBER_URL = `${COLLECTION_URL}/${RECORD_ID}`;
const NO_CONTENT = 204;
const CREATED = 201;
const UNPROCESSABLE = 422;
const SESSION_EXPIRED = 419;
const PRECOGNITION = "precognition";
const CONFIRM_HEADER = "X-Validated";
const FLAG_PARAM = "dry_run";
const FIELDS_PARAM = "only";
const MODE_HEADER = "X-Mode";
const MARKER_VALUE = "validate";
const INJECTED_VALUE = "1\r\nX-Injected: yes";
const OK = 200;
const products = makeResource({ path: "/api/products" });
const DATA = { title: "Lamp", sku: "L-1" };
const QUERY_FLAG: RestValidateOnly = {
  query: { [FLAG_PARAM]: "1" },
  fields: { param: FIELDS_PARAM },
  fieldSeparator: "|",
  confirm: { header: CONFIRM_HEADER },
};

const UNCONFIRMED_MESSAGE =
  "The API answered a validate-only request without confirming it; the data may have been saved";

const confirmedByHeader = (): Response =>
  new Response(null, { status: NO_CONTENT, headers: { [CONFIRM_HEADER]: "" } });

const confirmed = (): Response =>
  new Response(null, { status: NO_CONTENT, headers: { "Precognition-Success": "TRUE" } });

interface AdapterSetup {
  readonly recover?: () => Promise<boolean>;
  readonly mapping?: RestQueryMapping;
}

function adapterFor(
  validateOnly: RestValidateOnly | string | undefined,
  routes: Record<string, Route>,
  { recover, mapping }: AdapterSetup = {},
) {
  const fake = fakeFetch(routes);
  const adapter = createRestAdapter(restConfig(), {
    mapping: mapping ?? "laravel",
    validateOnly,
    fetch: fake.fetch,
    recover,
  });
  return { adapter, requests: fake.requests };
}

function withConfirm(extra: Partial<RestValidateOnly>): RestValidateOnly {
  return { confirm: { header: CONFIRM_HEADER }, ...extra };
}

function sequence(...responses: (() => Response)[]): Route {
  let call = 0;
  return () => {
    const respond = responses[Math.min(call, responses.length - 1)] ?? confirmed;
    call += 1;
    return respond();
  };
}

describe("REST validate-only", () => {
  it("should_send_precognition_headers_when_validating_create", async () => {
    const { adapter, requests } = adapterFor(PRECOGNITION, {
      [`POST ${COLLECTION_URL}`]: confirmed,
    });

    await adapter.validate(products, { mode: "create", data: DATA });

    const [sent] = requests;
    expect(sent?.headers.get("Precognition")).toBe("true");
    expect(sent?.headers.has("Precognition-Validate-Only")).toBe(false);
    expect(JSON.parse(sent?.body ?? "")).toEqual(DATA);
  });

  it("should_send_only_listed_fields_when_fields_are_given", async () => {
    const { adapter, requests } = adapterFor(PRECOGNITION, { [`PUT ${MEMBER_URL}`]: confirmed });

    await adapter.validate(products, {
      mode: "update",
      id: RECORD_ID,
      data: DATA,
      fields: ["title", "sku"],
    });

    expect(requests[0]?.headers.get("Precognition-Validate-Only")).toBe("title,sku");
  });

  it("should_send_query_flag_when_mapping_uses_param", async () => {
    const url = `${COLLECTION_URL}?${FLAG_PARAM}=1&${FIELDS_PARAM}=title%7Csku`;
    const { adapter, requests } = adapterFor(QUERY_FLAG, { [`POST ${url}`]: confirmedByHeader });

    await adapter.validate(products, { mode: "create", data: DATA, fields: ["title", "sku"] });

    expect(requests.map((r) => r.url)).toEqual([url]);
  });

  it("should_keep_validate_only_query_when_meta_names_the_same_param", async () => {
    const url = `${COLLECTION_URL}?${FLAG_PARAM}=1&${FIELDS_PARAM}=title`;
    const { adapter, requests } = adapterFor(QUERY_FLAG, { [`POST ${url}`]: confirmedByHeader });

    await adapter.validate(
      products,
      { mode: "create", data: DATA, fields: ["title"] },
      { meta: { query: { [FLAG_PARAM]: "0", [FIELDS_PARAM]: "sku" } } },
    );

    expect(requests.map((r) => r.url)).toEqual([url]);
  });

  it("should_keep_validate_only_headers_when_meta_names_the_same_headers", async () => {
    const { adapter, requests } = adapterFor(PRECOGNITION, { [`PUT ${MEMBER_URL}`]: confirmed });

    await adapter.validate(
      products,
      { mode: "update", id: RECORD_ID, data: DATA, fields: ["title"] },
      { meta: { headers: { Precognition: "false", "Precognition-Validate-Only": "sku" } } },
    );

    const [sent] = requests;
    expect(sent?.headers.get("Precognition")).toBe("true");
    expect(sent?.headers.get("Precognition-Validate-Only")).toBe("title");
  });

  it("should_keep_validate_only_header_when_method_override_uses_the_same_header", async () => {
    const mapping: RestQueryMapping = {
      ...presets.laravel,
      writes: {
        ...presets.laravel.writes,
        multipartUpdate: "methodOverride",
        methodOverride: { header: MODE_HEADER },
      },
    };
    const validateOnly = withConfirm({ headers: { [MODE_HEADER]: MARKER_VALUE } });
    const photo = new File(["png"], "photo.png", { type: "image/png" });
    const { adapter, requests } = adapterFor(
      validateOnly,
      { [`POST ${MEMBER_URL}`]: confirmedByHeader },
      { mapping },
    );

    await adapter.validate(products, { mode: "update", id: RECORD_ID, data: { photo } });

    expect(requests[0]?.headers.get(MODE_HEADER)).toBe(MARKER_VALUE);
  });

  it("should_resolve_when_confirmed_200_has_a_json_body", async () => {
    const answered = () =>
      new Response(JSON.stringify({ valid: true }), {
        status: OK,
        headers: { "Content-Type": "application/json", "Precognition-Success": "true" },
      });
    const { adapter } = adapterFor(PRECOGNITION, { [`POST ${COLLECTION_URL}`]: answered });

    const result = adapter.validate(products, { mode: "create", data: DATA });

    await expect(result).resolves.toBeUndefined();
  });

  it("should_resolve_when_confirmed_204", async () => {
    const { adapter } = adapterFor(PRECOGNITION, { [`POST ${COLLECTION_URL}`]: confirmed });

    const result = adapter.validate(products, { mode: "create", data: DATA });

    await expect(result).resolves.toBeUndefined();
  });

  it.each([
    ["missing", {}],
    ["different", { "Precognition-Success": "false" }],
  ])(
    "should_reject_answered_server_error_when_2xx_lacks_confirmation (%s header)",
    async (_case, headers) => {
      const saved = () => new Response(JSON.stringify({ id: 1 }), { status: CREATED, headers });
      const { adapter } = adapterFor(PRECOGNITION, { [`POST ${COLLECTION_URL}`]: saved });

      const result = adapter.validate(products, { mode: "create", data: DATA });

      await expect(result).rejects.toMatchObject({
        kind: "server",
        delivery: "answered",
        status: CREATED,
        message: UNCONFIRMED_MESSAGE,
      });
    },
  );

  it("should_map_field_errors_when_422", async () => {
    const { adapter } = adapterFor(PRECOGNITION, {
      [`POST ${COLLECTION_URL}`]: () =>
        jsonResponse(
          { message: "Invalid", errors: { sku: ["The sku has already been taken."] } },
          UNPROCESSABLE,
        ),
    });

    const result = adapter.validate(products, { mode: "create", data: DATA });

    await expect(result).rejects.toMatchObject({
      kind: "validation",
      status: UNPROCESSABLE,
      delivery: "answered",
      fieldErrors: { sku: ["The sku has already been taken."] },
    });
  });

  it("should_retry_once_when_419_and_recover_succeeds", async () => {
    const recover = vi.fn(() => Promise.resolve(true));
    const expired = () => jsonResponse({ message: "expired" }, SESSION_EXPIRED);
    const { adapter, requests } = adapterFor(
      PRECOGNITION,
      { [`POST ${COLLECTION_URL}`]: sequence(expired, confirmed) },
      { recover },
    );

    await adapter.validate(products, { mode: "create", data: DATA });

    expect(recover).toHaveBeenCalledTimes(1);
    expect(requests).toHaveLength(2);
    expect(requests[1]?.headers.get("Precognition")).toBe("true");
  });

  it("should_send_method_override_when_update_has_a_file", async () => {
    const photo = new File(["png"], "photo.png", { type: "image/png" });
    const { adapter, requests } = adapterFor(PRECOGNITION, {
      [`POST ${MEMBER_URL}`]: confirmed,
    });

    await adapter.validate(products, { mode: "update", id: RECORD_ID, data: { photo } });

    const [sent] = requests;
    expect(sent?.method).toBe("POST");
    expect(sent?.headers.get("Precognition")).toBe("true");
    expect(sent?.body).toMatch(/name="_method"\r\n\r\nPUT\r\n/);
  });

  it("should_validate_an_update_on_its_custom_update_route", async () => {
    const patch = makeOperation({
      id: "products.edit",
      method: "patch",
      path: "/api/products/{product}/edit",
      params: [
        { name: "product", in: "path", required: true, field: makeField({ name: "product" }) },
      ],
    });
    const routed = makeResource({
      path: "/api/products",
      writes: { update: { operation: patch.id } },
    });
    const fake = fakeFetch({ [`PATCH ${MEMBER_URL}/edit`]: confirmed });
    const adapter = createRestAdapter(restConfig({ resources: [routed], operations: [patch] }), {
      mapping: "laravel",
      validateOnly: PRECOGNITION,
      fetch: fake.fetch,
    });

    await adapter.validate(routed, { mode: "update", id: RECORD_ID, data: DATA });

    expect(fake.requests.map((r) => `${r.method} ${r.url}`)).toEqual([`PATCH ${MEMBER_URL}/edit`]);
  });

  it("should_reject_not_sent_when_update_lacks_id", async () => {
    const { adapter, requests } = adapterFor(PRECOGNITION, {});

    const result = adapter.validate(products, { mode: "update", data: DATA });

    await expect(result).rejects.toMatchObject({ kind: "server", delivery: "notSent" });
    expect(requests).toEqual([]);
  });

  it("should_reject_unsupported_without_request_when_not_configured", async () => {
    const { adapter, requests } = adapterFor(undefined, {});

    const result = adapter.validate(products, { mode: "create", data: DATA });

    await expect(result).rejects.toMatchObject({ kind: "unsupported", delivery: "notSent" });
    expect(requests).toEqual([]);
  });

  it("should_throw_at_creation_when_preset_is_unknown", () => {
    const act = () => adapterFor("dryRun", {});

    expect(act).toThrow(expect.objectContaining({ kind: "server" }));
    expect(act).toThrow(/RestAdapterOptions\.validateOnly.*dryRun/);
  });

  it.each([
    [
      "header, same case",
      withConfirm({ headers: { "X-Dry-Run": "1" }, fields: { header: "X-Dry-Run" } }),
    ],
    [
      "header, other case",
      withConfirm({ headers: { "X-Dry-Run": "1" }, fields: { header: "x-dry-run" } }),
    ],
    ["query param", withConfirm({ query: { [FLAG_PARAM]: "1" }, fields: { param: FLAG_PARAM } })],
  ])("should_throw_at_creation_when_fields_target_is_a_marker (%s)", (_case, mapping) => {
    const act = () => adapterFor(mapping, {});

    expect(act).toThrow(expect.objectContaining({ kind: "server" }));
    expect(act).toThrow(/RestAdapterOptions\.validateOnly.*fields/);
  });

  it("should_throw_at_creation_when_mapping_object_is_invalid", () => {
    const invalid = {
      headers: { "X-Dry-Run": "1" },
      confirm: { header: "Bad Header" },
    } satisfies RestValidateOnly;

    const act = () => adapterFor(invalid, {});

    expect(act).toThrow(expect.objectContaining({ kind: "server" }));
    expect(act).toThrow(/RestAdapterOptions\.validateOnly/);
  });

  it.each([
    ["no headers or query", withConfirm({})],
    ["empty headers and query", withConfirm({ headers: {}, query: {} })],
  ])("should_throw_at_creation_when_mapping_has_no_validate_only_marker (%s)", (_case, mapping) => {
    const act = () => adapterFor(mapping, {});

    expect(act).toThrow(expect.objectContaining({ kind: "server" }));
    expect(act).toThrow(/RestAdapterOptions\.validateOnly/);
  });

  it.each([
    ["empty header value", withConfirm({ headers: { "X-Dry-Run": "" } })],
    ["empty query value", withConfirm({ query: { [FLAG_PARAM]: "" } })],
    [
      "empty confirm value",
      { headers: { "X-Dry-Run": "1" }, confirm: { header: CONFIRM_HEADER, value: "" } },
    ],
  ])("should_throw_at_creation_when_value_is_empty (%s)", (_case, mapping) => {
    const act = () => adapterFor(mapping, {});

    expect(act).toThrow(/RestAdapterOptions\.validateOnly/);
  });

  it.each([
    ["header value", withConfirm({ headers: { "X-Dry-Run": INJECTED_VALUE } })],
    [
      "confirm value",
      withConfirm({
        headers: { "X-Dry-Run": "1" },
        confirm: { header: CONFIRM_HEADER, value: INJECTED_VALUE },
      }),
    ],
    ["header name", withConfirm({ headers: { [`X-Dry-Run${INJECTED_VALUE}`]: "1" } })],
    [
      "field separator",
      withConfirm({
        headers: { "X-Dry-Run": "1" },
        fields: { header: "X-Only" },
        fieldSeparator: INJECTED_VALUE,
      }),
    ],
  ])("should_throw_without_echoing_value_when_line_break_is_present (%s)", (_case, mapping) => {
    const act = () => adapterFor(mapping, {});

    expect(act).toThrow(/RestAdapterOptions\.validateOnly/);
    expect(act).not.toThrow(/X-Injected/);
  });

  it("should_report_validate_only_capability_when_configured", () => {
    const { adapter } = adapterFor(PRECOGNITION, {});

    const capabilities = adapter.capabilities(products);

    expect(capabilities.validateOnly).toBe(true);
  });

  it("should_report_no_validate_only_capability_when_not_configured", () => {
    const { adapter } = adapterFor(undefined, {});

    const capabilities = adapter.capabilities(products);

    expect(capabilities.validateOnly).toBe(false);
  });
});
