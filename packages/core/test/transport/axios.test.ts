import { createServer } from "node:http";
import type { IncomingMessage, Server } from "node:http";
import type { AddressInfo } from "node:net";
import axios from "axios";
import type { AxiosRequestConfig, AxiosResponse } from "axios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AdminError } from "../../src/errors.js";
import { createQuery, fetchFromAxios } from "../../src/index.js";
import { createRestAdapter } from "../../src/openapi/index.js";
import { makeResource, restConfig } from "../factories.js";
import { bytesOf, fakeAxios, jsonReply } from "./fake-axios.js";

const BASE = "https://api.test";
const PRODUCTS = `${BASE}/products`;
const NO_CONTENT = 204;
const UNPROCESSABLE = 422;
const SERVER_ERROR = 500;
const NOT_MODIFIED = 304;
const OK = 200;
const AUTH_HEADER = "authorization";
const BEARER = "Bearer token";
const API_KEY_NAME = "X-Api-Key";
const API_KEY = "k-123";
const products = makeResource();

async function caught(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => new Error("Expected a rejection, but the call succeeded"),
    (error: unknown) => error,
  );
}

function networkFailure(): Error {
  return Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" });
}

describe("fetchFromAxios responses", () => {
  it.each([OK, UNPROCESSABLE, SERVER_ERROR])(
    "should_resolve_with_status_when_server_replies_%i",
    async (status) => {
      const { instance } = fakeAxios(async () => jsonReply({ ok: false }, status));

      const res = await fetchFromAxios(instance)(PRODUCTS);

      expect(res.status).toBe(status);
      expect(await res.json()).toEqual({ ok: false });
    },
  );

  it.each([NO_CONTENT, 205, NOT_MODIFIED])(
    "should_return_null_body_when_status_is_%i",
    async (status) => {
      const { instance } = fakeAxios(async () => ({
        status,
        statusText: "",
        headers: {},
        data: new ArrayBuffer(0),
      }));

      const res = await fetchFromAxios(instance)(PRODUCTS);

      expect(res.status).toBe(status);
      expect(res.body).toBeNull();
    },
  );

  it("should_expose_status_text_when_axios_provides_it", async () => {
    const { instance } = fakeAxios(async () => ({
      status: UNPROCESSABLE,
      statusText: "Unprocessable Content",
      headers: {},
      data: new ArrayBuffer(0),
    }));

    const res = await fetchFromAxios(instance)(PRODUCTS);

    expect(res.statusText).toBe("Unprocessable Content");
  });

  it("should_flatten_headers_when_values_are_arrays_numbers_or_missing", async () => {
    const { instance } = fakeAxios(async () => ({
      status: OK,
      statusText: "",
      headers: {
        "set-cookie": ["a=1", "b=2"],
        "x-total": 42,
        "x-flag": true,
        "x-empty": null,
        "x-undefined": undefined,
        "content-type": "text/plain",
      },
      data: bytesOf("hi"),
    }));

    const res = await fetchFromAxios(instance)(PRODUCTS);

    expect(res.headers.getSetCookie()).toEqual(["a=1", "b=2"]);
    expect(res.headers.get("x-total")).toBe("42");
    expect(res.headers.get("x-flag")).toBe("true");
    expect(res.headers.has("x-empty")).toBe(false);
    expect(res.headers.has("x-undefined")).toBe(false);
    expect(await res.text()).toBe("hi");
  });

  it("should_preserve_bytes_when_body_is_binary", async () => {
    const bytes = new Uint8Array([0, 255, 128, 7]);
    const { instance } = fakeAxios(async () => ({
      status: OK,
      statusText: "",
      headers: {},
      data: bytes,
    }));

    const res = await fetchFromAxios(instance)(PRODUCTS);

    expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes);
  });

  it("should_serialize_body_when_interceptor_returns_a_parsed_object", async () => {
    const { instance } = fakeAxios(async () => ({
      status: OK,
      statusText: "",
      headers: {},
      data: { id: 1 },
    }));

    const res = await fetchFromAxios(instance)(PRODUCTS);

    expect(await res.json()).toEqual({ id: 1 });
  });

  it("should_return_empty_body_when_data_is_undefined", async () => {
    const { instance } = fakeAxios(async () => ({
      status: OK,
      statusText: "",
      headers: {},
      data: undefined,
    }));

    const res = await fetchFromAxios(instance)(PRODUCTS);

    expect(await res.text()).toBe("");
  });

  it("should_return_the_response_when_the_instance_rejects_with_one_attached", async () => {
    const { instance } = fakeAxios(async () => {
      throw Object.assign(new Error("Request failed"), { response: jsonReply({}, 401) });
    });

    const res = await fetchFromAxios(instance)(PRODUCTS);

    expect(res.status).toBe(401);
  });
});

describe("fetchFromAxios requests", () => {
  it("should_send_every_request_through_the_instance_when_called", async () => {
    const { instance, configs } = fakeAxios(async () => jsonReply({}));
    const controller = new AbortController();

    await fetchFromAxios(instance)("/products?page=1", {
      method: "post",
      headers: { Accept: "application/json", [AUTH_HEADER]: BEARER },
      signal: controller.signal,
    });

    expect(configs).toHaveLength(1);
    expect(configs[0]).toMatchObject({
      url: "/products?page=1",
      method: "POST",
      headers: { accept: "application/json", [AUTH_HEADER]: BEARER },
      responseType: "arraybuffer",
      signal: controller.signal,
    });
    expect(configs[0]?.validateStatus?.(SERVER_ERROR)).toBe(true);
  });

  it("should_default_to_get_when_no_method_is_given", async () => {
    const { instance, configs } = fakeAxios(async () => jsonReply({}));

    await fetchFromAxios(instance)(PRODUCTS);

    expect(configs[0]?.method).toBe("GET");
    expect(configs[0]?.data).toBeUndefined();
    expect(configs[0]?.signal).toBeUndefined();
  });

  it("should_not_set_base_url_when_url_is_relative", async () => {
    const { instance, configs } = fakeAxios(async () => jsonReply({}));

    await fetchFromAxios(instance)("/products");

    expect(configs[0]?.url).toBe("/products");
    expect(configs[0]).not.toHaveProperty("baseURL");
  });

  it("should_use_the_href_when_input_is_a_url_object", async () => {
    const { instance, configs } = fakeAxios(async () => jsonReply({}));

    await fetchFromAxios(instance)(new URL(PRODUCTS));

    expect(configs[0]?.url).toBe(PRODUCTS);
  });

  it("should_read_method_url_headers_and_body_when_input_is_a_request", async () => {
    const { instance, configs } = fakeAxios(async () => jsonReply({}));
    const request = new Request(PRODUCTS, {
      method: "PUT",
      headers: { "X-One": "1" },
      body: "payload",
    });

    await fetchFromAxios(instance)(request);

    expect(configs[0]?.method).toBe("PUT");
    expect(configs[0]?.url).toBe(PRODUCTS);
    expect(configs[0]?.headers?.["x-one"]).toBe("1");
    expect(new TextDecoder().decode(configs[0]?.data as ArrayBuffer)).toBe("payload");
  });

  it("should_let_init_override_the_request_when_both_are_given", async () => {
    const { instance, configs } = fakeAxios(async () => jsonReply({}));
    const request = new Request(PRODUCTS, { method: "PUT", headers: { "X-One": "1" } });

    await fetchFromAxios(instance)(request, { method: "PATCH", headers: { "X-One": "2" } });

    expect(configs[0]?.method).toBe("PATCH");
    expect(configs[0]?.headers?.["x-one"]).toBe("2");
  });

  it("should_merge_request_and_init_headers_with_init_winning", async () => {
    const { instance, configs } = fakeAxios(async () => jsonReply({}));
    const request = new Request(PRODUCTS, { headers: { [AUTH_HEADER]: BEARER, "X-One": "1" } });

    await fetchFromAxios(instance)(request, { headers: { "X-One": "2", "X-Two": "2" } });

    expect(configs[0]?.headers).toEqual({ [AUTH_HEADER]: BEARER, "x-one": "2", "x-two": "2" });
  });

  it("should_send_a_typed_array_view_as_its_own_bytes", async () => {
    const { instance } = fakeAxios(async () => ({
      status: OK,
      statusText: "",
      headers: {},
      data: new Uint8Array(bytesOf("xxabcxx"), 2, 3),
    }));

    const res = await fetchFromAxios(instance)(PRODUCTS);

    expect(await res.text()).toBe("abc");
  });

  it.each([
    ["a string", "{}"],
    ["form data", new FormData()],
    ["url search params", new URLSearchParams({ a: "1" })],
    ["a blob", new Blob(["x"])],
  ])("should_pass_the_body_through_when_it_is_%s", async (_label, body) => {
    const { instance, configs } = fakeAxios(async () => jsonReply({}));

    await fetchFromAxios(instance)(PRODUCTS, { method: "POST", body });

    expect(configs[0]?.data).toBe(body);
  });

  it("should_buffer_the_body_when_it_is_a_stream", async () => {
    const { instance, configs } = fakeAxios(async () => jsonReply({}));
    const body = new Response("streamed").body;

    await fetchFromAxios(instance)(PRODUCTS, { method: "POST", body });

    expect(new TextDecoder().decode(configs[0]?.data as ArrayBuffer)).toBe("streamed");
  });
});

describe("fetchFromAxios failures", () => {
  it("should_reject_with_abort_error_without_calling_the_instance_when_already_aborted", async () => {
    const { instance, configs } = fakeAxios(async () => jsonReply({}));
    const controller = new AbortController();
    controller.abort();

    const error = await caught(fetchFromAxios(instance)(PRODUCTS, { signal: controller.signal }));

    expect(error).toBeInstanceOf(DOMException);
    expect((error as DOMException).name).toBe("AbortError");
    expect(configs).toHaveLength(0);
  });

  it("should_reject_without_reading_the_body_when_the_request_signal_is_already_aborted", async () => {
    const { instance, configs } = fakeAxios(async () => jsonReply({}));
    const controller = new AbortController();
    controller.abort();
    const request = new Request(PRODUCTS, {
      method: "POST",
      body: "payload",
      signal: controller.signal,
    });

    const error = await caught(fetchFromAxios(instance)(request));

    expect(error).toMatchObject({ name: "AbortError" });
    expect(request.bodyUsed).toBe(false);
    expect(configs).toHaveLength(0);
  });

  it("should_reject_with_abort_error_when_axios_reports_a_cancellation", async () => {
    const { instance } = fakeAxios(async () => {
      throw Object.assign(new Error("canceled"), { code: "ERR_CANCELED" });
    });

    const error = await caught(fetchFromAxios(instance)(PRODUCTS));

    expect(error).toBeInstanceOf(DOMException);
    expect((error as DOMException).name).toBe("AbortError");
  });

  it("should_reject_with_abort_error_when_signal_aborts_during_the_call", async () => {
    const controller = new AbortController();
    const { instance } = fakeAxios(async () => {
      controller.abort();
      throw new Error("socket hang up");
    });

    const error = await caught(fetchFromAxios(instance)(PRODUCTS, { signal: controller.signal }));

    expect((error as DOMException).name).toBe("AbortError");
  });

  it("should_reject_with_type_error_and_cause_when_network_fails", async () => {
    const cause = networkFailure();
    const { instance } = fakeAxios(async () => {
      throw cause;
    });

    const error = await caught(fetchFromAxios(instance)(PRODUCTS));

    expect(error).toBeInstanceOf(TypeError);
    expect((error as TypeError).message).toBe("Network request failed");
    expect((error as TypeError).cause).toBe(cause);
  });

  it("should_reject_with_type_error_when_axios_rejects_a_bad_option", async () => {
    const { instance } = fakeAxios(async () => {
      throw Object.assign(new Error("bad option"), { code: "ERR_BAD_OPTION" });
    });

    const error = await caught(fetchFromAxios(instance)(PRODUCTS));

    expect(error).toBeInstanceOf(TypeError);
  });
});

const laravelAdapter = (instance: ReturnType<typeof fakeAxios>["instance"]) =>
  createRestAdapter(restConfig(), { mapping: "laravel", fetch: fetchFromAxios(instance) });

async function adminError(promise: Promise<unknown>): Promise<AdminError> {
  const error = await caught(promise);
  if (!(error instanceof AdminError)) throw error;
  return error;
}

describe("REST adapter over the axios transport", () => {
  it("should_list_records_when_the_server_replies_through_axios", async () => {
    const { instance, configs } = fakeAxios(async () =>
      jsonReply({ data: [{ id: 1 }], meta: { total: 1 } }),
    );

    const result = await laravelAdapter(instance).list(products, createQuery());

    expect(result).toEqual({ items: [{ id: 1 }], total: 1 });
    expect(configs[0]?.url).toBe(`${PRODUCTS}?page=1&per_page=25`);
  });

  it("should_send_static_auth_when_requests_go_through_axios", async () => {
    const { instance, configs } = fakeAxios(async () =>
      jsonReply({ data: [], meta: { total: 0 } }),
    );
    const adapter = createRestAdapter(restConfig(), {
      mapping: "laravel",
      fetch: fetchFromAxios(instance),
      auth: { kind: "apiKey", name: API_KEY_NAME, value: API_KEY },
    });

    await adapter.list(products, createQuery());

    expect(configs[0]?.headers).toMatchObject({ [API_KEY_NAME.toLowerCase()]: API_KEY });
  });

  it("should_map_field_errors_when_axios_replies_422", async () => {
    const { instance } = fakeAxios(async () =>
      jsonReply({ message: "Invalid", errors: { name: ["Required"] } }, UNPROCESSABLE),
    );

    const error = await adminError(laravelAdapter(instance).create(products, {}));

    expect(error.kind).toBe("validation");
    expect(error.fieldErrors?.["name"]).toEqual(["Required"]);
  });

  it("should_pass_form_data_to_axios_without_a_content_type_when_writing_files", async () => {
    const { instance, configs } = fakeAxios(async () => jsonReply({ id: 1 }));
    const photo = new File(["png"], "photo.png", { type: "image/png" });

    await laravelAdapter(instance).create(products, { photo });

    const data = configs[0]?.data;
    expect(data).toBeInstanceOf(FormData);
    expect((data as FormData).get("photo")).toBeInstanceOf(File);
    expect(configs[0]?.headers).not.toHaveProperty("content-type");
  });

  it("should_mark_not_sent_when_aborted_before_sending", async () => {
    const { instance, configs } = fakeAxios(async () => jsonReply({}));
    const controller = new AbortController();
    controller.abort();

    const error = await adminError(
      laravelAdapter(instance).get(products, 1, { signal: controller.signal }),
    );

    expect(error.delivery).toBe("notSent");
    expect(configs).toHaveLength(0);
  });

  it("should_mark_sent_when_aborted_after_sending", async () => {
    const controller = new AbortController();
    const { instance } = fakeAxios(async () => {
      controller.abort();
      throw Object.assign(new Error("canceled"), { code: "ERR_CANCELED" });
    });

    const error = await adminError(
      laravelAdapter(instance).get(products, 1, { signal: controller.signal }),
    );

    expect(error.kind).toBe("network");
    expect(error.delivery).toBe("sent");
  });

  it("should_mark_sent_when_the_network_fails", async () => {
    const { instance } = fakeAxios(async () => {
      throw networkFailure();
    });

    const error = await adminError(laravelAdapter(instance).get(products, 1));

    expect(error.kind).toBe("network");
    expect(error.delivery).toBe("sent");
  });

  it("should_mark_sent_when_axios_rejects_a_bad_option", async () => {
    const { instance } = fakeAxios(async () => {
      throw Object.assign(new Error("bad option"), { code: "ERR_BAD_OPTION" });
    });

    const error = await adminError(laravelAdapter(instance).get(products, 1));

    expect(error.kind).toBe("network");
    expect(error.delivery).toBe("sent");
  });
});

describe("Orval mutator wrapped with fetchFromAxios", () => {
  it("should_send_the_request_through_the_mutator_when_wrapped", async () => {
    const received: AxiosRequestConfig[] = [];
    const customInstance = async <T>(config: AxiosRequestConfig): Promise<AxiosResponse<T>> => {
      received.push(config);
      return {
        status: OK,
        statusText: "OK",
        headers: {},
        config: {} as AxiosResponse["config"],
        data: bytesOf(JSON.stringify({ data: [], meta: { total: 0 } })) as T,
      };
    };

    const result = await laravelAdapter({ request: customInstance }).list(products, createQuery());

    expect(result).toEqual({ items: [], total: 0 });
    expect(received[0]?.method).toBe("GET");
  });
});

describe("fetchFromAxios with a real axios instance", () => {
  const seen: { headers: IncomingMessage["headers"]; body: string }[] = [];
  let server: Server;
  let baseURL: string;

  beforeAll(async () => {
    server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        seen.push({ headers: req.headers, body: Buffer.concat(chunks).toString("latin1") });
        const failing = req.url?.startsWith("/invalid") === true;
        res.writeHead(failing ? UNPROCESSABLE : OK, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify(
            failing
              ? { message: "Invalid", errors: { name: ["Required"] } }
              : { data: [{ id: 1 }], meta: { total: 1 } },
          ),
        );
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("should_apply_base_url_and_interceptors_when_instance_is_real", async () => {
    const client = axios.create({ baseURL });
    client.interceptors.request.use((config) => {
      config.headers.set("X-Project-Auth", "secret");
      return config;
    });
    seen.length = 0;

    const res = await fetchFromAxios(client)("/products");

    expect(res.status).toBe(OK);
    expect(await res.json()).toEqual({ data: [{ id: 1 }], meta: { total: 1 } });
    expect(seen[0]?.headers["x-project-auth"]).toBe("secret");
  });

  it("should_not_throw_on_422_when_instance_is_real", async () => {
    const res = await fetchFromAxios(axios.create({ baseURL }))("/invalid");

    expect(res.status).toBe(UNPROCESSABLE);
    expect(res.headers.get("content-type")).toBe("application/json");
  });

  it("should_send_multipart_when_writing_a_file_through_real_axios", async () => {
    seen.length = 0;
    const adapter = createRestAdapter(restConfig({ baseUrl: baseURL }), {
      mapping: "laravel",
      fetch: fetchFromAxios(axios.create()),
    });
    const photo = new File(["pngbytes"], "photo.png", { type: "image/png" });

    await adapter.create(products, { photo });

    expect(seen[0]?.headers["content-type"]).toMatch(/^multipart\/form-data; boundary=/);
    expect(seen[0]?.body).toContain("pngbytes");
  });

  it("should_mark_sent_when_a_request_interceptor_rejects", async () => {
    const client = axios.create({ baseURL });
    client.interceptors.request.use(() => Promise.reject(new Error("no token")));
    const adapter = createRestAdapter(restConfig({ baseUrl: baseURL }), {
      mapping: "laravel",
      fetch: fetchFromAxios(client),
    });

    const error = await caught(adapter.get(products, 1));

    expect(error).toMatchObject({
      kind: "network",
      message: "Network request failed",
      delivery: "sent",
    });
  });

  it("should_reject_with_type_error_when_the_server_is_unreachable", async () => {
    const client = axios.create({ baseURL: "http://127.0.0.1:1" });

    const error = await caught(fetchFromAxios(client)("/products"));

    expect(error).toBeInstanceOf(TypeError);
  });

  it("should_reject_with_abort_error_when_signal_aborts_a_real_request", async () => {
    const controller = new AbortController();
    controller.abort();

    const error = await caught(
      fetchFromAxios(axios.create({ baseURL }))("/products", { signal: controller.signal }),
    );

    expect((error as DOMException).name).toBe("AbortError");
  });
});
