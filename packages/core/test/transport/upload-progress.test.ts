import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminError } from "../../src/errors.js";
import { createRestAdapter } from "../../src/openapi/index.js";
import { makeField, makeOperation, makeResource, restConfig } from "../factories.js";
import { jsonResponse } from "../fake-fetch.js";

const BASE = "https://api.test";
const UPLOAD_PATH = "/api/products/{product}/images";
const UPLOAD_URL = `${BASE}/api/products/7/images`;
const PRODUCT_ID = 7;
const TOTAL_BYTES = 400;
const HALF_BYTES = 200;
const HTTP_CREATED = 201;
const HTTP_UNPROCESSABLE = 422;

interface Sent {
  readonly method: string;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: unknown;
  readonly withCredentials: boolean;
}

type Reply = (xhr: FakeXhr) => void;

interface Progress {
  readonly lengthComputable: boolean;
  readonly loaded: number;
  readonly total: number;
}

let reply: Reply = () => undefined;
const sent: Sent[] = [];

class FakeXhr {
  status = 0;
  statusText = "";
  response: ArrayBuffer | null = null;
  responseType = "";
  withCredentials = false;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  onabort: (() => void) | null = null;
  readonly upload: { onprogress: ((event: Progress) => void) | null } = {
    onprogress: null,
  };
  private method = "";
  private url = "";
  private readonly headers: Record<string, string> = {};
  private replyHeaders = "";

  open(method: string, url: string): void {
    this.method = method;
    this.url = url;
  }

  setRequestHeader(name: string, value: string): void {
    this.headers[name] = value;
  }

  getAllResponseHeaders(): string {
    return this.replyHeaders;
  }

  send(body: unknown): void {
    sent.push({
      method: this.method,
      url: this.url,
      headers: this.headers,
      body,
      withCredentials: this.withCredentials,
    });
    reply(this);
  }

  abort(): void {
    this.onabort?.();
  }

  progress(loaded: number, total: number): void {
    this.upload.onprogress?.({ lengthComputable: true, loaded, total });
  }

  answer(status: number, body: unknown, statusText = ""): void {
    this.status = status;
    this.statusText = statusText;
    this.replyHeaders = "content-type: application/json\r\nx-request-id: 9\r\n";
    this.response = new TextEncoder().encode(JSON.stringify(body)).buffer;
    this.onload?.();
  }
}

const upload = makeOperation({
  id: "products.images.upload",
  method: "post",
  path: UPLOAD_PATH,
  params: [{ name: "product", in: "path", required: true, field: makeField({ name: "product" }) }],
});

function photo(): { readonly image: Blob } {
  return { image: new Blob(["x".repeat(TOTAL_BYTES)], { type: "image/png" }) };
}

function adapter(fetch?: typeof globalThis.fetch) {
  return createRestAdapter(restConfig(), {
    mapping: "generic",
    ...(fetch !== undefined && { fetch }),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  sent.length = 0;
  reply = () => undefined;
});

describe("upload progress", () => {
  it("should_report_sent_bytes_when_a_body_is_uploaded_with_progress", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    reply = (xhr) => {
      xhr.progress(HALF_BYTES, TOTAL_BYTES);
      xhr.progress(TOTAL_BYTES, TOTAL_BYTES);
      xhr.answer(HTTP_CREATED, { id: 1 });
    };
    const progress: [number, number][] = [];

    const result = await adapter().invoke(
      upload,
      { path: { product: PRODUCT_ID }, body: photo() },
      { onUploadProgress: (loaded, total) => progress.push([loaded, total]) },
    );

    expect(result).toEqual({ id: 1 });
    expect(progress).toEqual([
      [HALF_BYTES, TOTAL_BYTES],
      [TOTAL_BYTES, TOTAL_BYTES],
    ]);
    expect(sent).toEqual([
      expect.objectContaining({ method: "POST", url: UPLOAD_URL, withCredentials: true }),
    ]);
    expect(sent[0]?.body).toBeInstanceOf(FormData);
    expect(Object.keys(sent[0]?.headers ?? {}).map((name) => name.toLowerCase())).not.toContain(
      "content-type",
    );
  });

  it("should_map_error_answers_the_same_way_when_progress_is_tracked", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    reply = (xhr) => xhr.answer(HTTP_UNPROCESSABLE, { message: "Too large" });

    const error = await adapter()
      .invoke(
        upload,
        { path: { product: PRODUCT_ID }, body: photo() },
        { onUploadProgress: () => undefined },
      )
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(AdminError);
    expect(error).toMatchObject({ kind: "validation", status: HTTP_UNPROCESSABLE });
  });

  it("should_abort_the_upload_when_the_signal_fires", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const controller = new AbortController();
    reply = () => controller.abort();

    const error = await adapter()
      .invoke(
        upload,
        { path: { product: PRODUCT_ID }, body: photo() },
        { onUploadProgress: () => undefined, signal: controller.signal },
      )
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(Error);
    expect(sent).toHaveLength(1);
  });

  it("should_use_the_configured_fetch_when_one_is_given", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const fetch = vi.fn<typeof globalThis.fetch>(async () => jsonResponse({ id: 2 }, HTTP_CREATED));
    const progress = vi.fn();

    const result = await adapter(fetch).invoke(
      upload,
      { path: { product: PRODUCT_ID }, body: photo() },
      { onUploadProgress: progress },
    );

    expect(result).toEqual({ id: 2 });
    expect(fetch).toHaveBeenCalledOnce();
    expect(sent).toEqual([]);
  });

  it("should_use_fetch_when_no_progress_is_requested", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const fetch = vi.fn<typeof globalThis.fetch>(async () => jsonResponse({ id: 3 }, HTTP_CREATED));
    vi.stubGlobal("fetch", fetch);

    await adapter().invoke(upload, { path: { product: PRODUCT_ID }, body: photo() });

    expect(fetch).toHaveBeenCalledOnce();
    expect(sent).toEqual([]);
  });

  it("should_report_sent_bytes_when_a_record_with_a_file_is_created_or_updated", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    reply = (xhr) => {
      xhr.progress(HALF_BYTES, TOTAL_BYTES);
      xhr.answer(HTTP_CREATED, { id: PRODUCT_ID });
    };
    const progress: [number, number][] = [];
    const onUploadProgress = (loaded: number, total: number) => progress.push([loaded, total]);
    const products = makeResource();

    await adapter().create(products, photo(), { onUploadProgress });
    await adapter().update(products, PRODUCT_ID, photo(), { onUploadProgress });

    expect(progress).toEqual([
      [HALF_BYTES, TOTAL_BYTES],
      [HALF_BYTES, TOTAL_BYTES],
    ]);
    expect(sent.map((request) => request.body instanceof FormData)).toEqual([true, true]);
  });
});
