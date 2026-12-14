import { abortRejection } from "../internal/abort-error.js";

export interface AxiosLikeRequestConfig {
  readonly url: string;
  readonly method: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly data?: unknown;
  readonly responseType: "arraybuffer";
  readonly validateStatus: (status: number) => boolean;
  readonly signal?: AbortSignal;
}

export interface AxiosLikeResponse<T = unknown> {
  readonly status: number;
  readonly statusText: string;
  readonly headers: Readonly<Record<string, unknown>>;
  readonly data: T;
}

export interface AxiosLikeInstance {
  request<T = unknown>(config: AxiosLikeRequestConfig): Promise<AxiosLikeResponse<T>>;
}

interface ResolvedCall {
  readonly url: string;
  readonly method: string;
  readonly headers: Headers;
  readonly body: unknown;
  readonly signal: AbortSignal | undefined;
}

const NULL_BODY_STATUSES: ReadonlySet<number> = new Set([204, 205, 304]);
const CANCELED_CODE = "ERR_CANCELED";

function urlOf(input: Request | URL | string): string {
  if (typeof input === "string") return input;
  return input instanceof URL ? input.href : input.url;
}

async function bodyOf(input: Request | URL | string, init: RequestInit | undefined) {
  const body = init?.body;
  if (body instanceof ReadableStream) return new Response(body).arrayBuffer();
  if (body !== undefined && body !== null) return body;
  if (!(input instanceof Request) || input.body === null) return undefined;
  return input.arrayBuffer();
}

function signalOf(
  input: Request | URL | string,
  init: RequestInit | undefined,
): AbortSignal | undefined {
  return init?.signal ?? (input instanceof Request ? input.signal : undefined);
}

async function resolveCall(
  input: Request | URL | string,
  init: RequestInit | undefined,
): Promise<ResolvedCall> {
  const request = input instanceof Request ? input : undefined;
  const headers = new Headers(request?.headers);
  new Headers(init?.headers).forEach((value, name) => headers.set(name, value));
  return {
    url: urlOf(input),
    method: (init?.method ?? request?.method ?? "GET").toUpperCase(),
    headers,
    body: await bodyOf(input, init),
    signal: signalOf(input, init),
  };
}

function toConfig(call: ResolvedCall): AxiosLikeRequestConfig {
  return {
    url: call.url,
    method: call.method,
    headers: Object.fromEntries(call.headers),
    responseType: "arraybuffer",
    validateStatus: () => true,
    ...(call.body !== undefined && { data: call.body }),
    ...(call.signal !== undefined && { signal: call.signal }),
  };
}

function toHeaders(raw: Readonly<Record<string, unknown>>): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(raw)) {
    if (value === undefined || value === null) continue;
    for (const item of Array.isArray(value) ? value : [value]) headers.append(name, String(item));
  }
  return headers;
}

function toBody(data: unknown): BodyInit | null {
  if (data === undefined || data === null) return null;
  if (typeof data === "string" || data instanceof Blob || data instanceof ArrayBuffer) return data;
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice();
  }
  return JSON.stringify(data);
}

function toResponse(reply: AxiosLikeResponse): Response {
  return new Response(NULL_BODY_STATUSES.has(reply.status) ? null : toBody(reply.data), {
    status: reply.status,
    statusText: reply.statusText,
    headers: toHeaders(reply.headers),
  });
}

function isReplyLike(value: unknown): value is AxiosLikeResponse {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    typeof value.status === "number" &&
    "headers" in value &&
    typeof value.headers === "object" &&
    value.headers !== null
  );
}

function attachedReply(error: unknown): AxiosLikeResponse | undefined {
  if (typeof error !== "object" || error === null || !("response" in error)) return undefined;
  return isReplyLike(error.response) ? error.response : undefined;
}

function isCancellation(error: unknown, signal: AbortSignal | undefined): boolean {
  if (signal?.aborted === true) return true;
  return (
    typeof error === "object" && error !== null && "code" in error && error.code === CANCELED_CODE
  );
}

function toRejection(error: unknown, signal: AbortSignal | undefined): Response {
  if (isCancellation(error, signal)) throw abortRejection();
  const reply = attachedReply(error);
  if (reply !== undefined) return toResponse(reply);
  throw new TypeError("Network request failed", { cause: error });
}

export function fetchFromAxios(instance: AxiosLikeInstance): typeof fetch {
  return async (input, init) => {
    if (signalOf(input, init)?.aborted === true) throw abortRejection();
    const call = await resolveCall(input, init);
    try {
      return toResponse(await instance.request(toConfig(call)));
    } catch (error) {
      return toRejection(error, call.signal);
    }
  };
}
