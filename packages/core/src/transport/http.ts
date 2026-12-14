import { AdminError } from "../errors.js";
import { abortError } from "../internal/abort-error.js";
import { copyAdminError } from "../internal/copy-admin-error.js";
import { notSent } from "../internal/delivery.js";
import { isJsonMediaType, mediaTypeOf } from "../internal/media-type.js";
import { authRequestParts } from "./auth.js";
import type { StaticAuth } from "./auth.js";
import { isHeaderName } from "./header.js";
import { sendTracked, trackableBody } from "./upload.js";
import type { UploadProgress } from "./upload.js";

type Values = Readonly<Record<string, string>>;

interface HttpOptions {
  readonly fetch?: typeof fetch;
  readonly headers?: () => Values | Promise<Values>;
  readonly query?: () => Values | Promise<Values>;
  readonly credentials?: RequestCredentials;
  readonly auth?: StaticAuth;
  readonly recover?: (error: AdminError) => Promise<boolean>;
  readonly protectProtocolHeaders?: boolean;
}

export interface HttpRequest {
  readonly method: string;
  readonly url: string;
  readonly body?: BodyInit;
  readonly contentType?: string;
  readonly accept?: string;
  readonly signal?: AbortSignal;
  readonly headers?: Values;
  readonly metaHeaders?: Values;
  readonly markerHeaders?: Values;
  readonly onUploadProgress?: UploadProgress;
}

export function resolveUrl(url: string): string {
  if (URL.canParse(url)) return url;
  if (typeof location === "undefined")
    throw new AdminError(
      "server",
      "Relative endpoint URLs require a browser location; configure an absolute URL",
      { delivery: "notSent" },
    );
  return new URL(url, location.origin).href;
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError(signal, "notSent");
}

export async function cancellable<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  let abort: () => void = () => undefined;
  const cancelled = new Promise<never>((_resolve, reject) => {
    abort = () => reject(abortError(signal, "notSent"));
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
  });
  try {
    return await Promise.race([promise, cancelled]);
  } finally {
    signal.removeEventListener("abort", abort);
  }
}

function isFile(response: Response): boolean {
  const type = mediaTypeOf(response.headers.get("Content-Type") ?? "");
  return response.ok && type !== "" && !isJsonMediaType(type) && !type.startsWith("text/plain");
}

const ENCODED_NAME = /filename\*\s*=\s*(?:[\w-]+'[\w-]*')?([^;]+)/i;
const PLAIN_NAME = /filename\s*=\s*"?([^";]+)"?/i;

function fileName(response: Response): string | undefined {
  const header = response.headers.get("Content-Disposition") ?? "";
  const encoded = ENCODED_NAME.exec(header)?.[1];
  if (encoded !== undefined) {
    try {
      return decodeURIComponent(encoded.trim().replace(/^"|"$/g, ""));
    } catch {
      return undefined;
    }
  }
  return PLAIN_NAME.exec(header)?.[1]?.trim() || undefined;
}

export async function responseBody(response: Response): Promise<unknown> {
  if (isFile(response)) {
    try {
      const blob = await response.blob();
      const name = fileName(response);
      return name === undefined ? blob : new File([blob], name, { type: blob.type });
    } catch (cause) {
      throw new AdminError("network", "Failed to read response body", { cause, delivery: "sent" });
    }
  }
  let text: string;
  try {
    text = await response.text();
  } catch (cause) {
    throw new AdminError("network", "Failed to read response body", { cause, delivery: "sent" });
  }
  if (!text.trim()) return undefined;
  try {
    return JSON.parse(text);
  } catch (cause) {
    if (!response.ok) return undefined;
    throw new AdminError("server", `HTTP ${response.status}: response is not valid JSON`, {
      status: response.status,
      cause,
      delivery: "sent",
    });
  }
}

function setHeader(headers: Headers, name: string, value: string): void {
  try {
    headers.set(name, value);
  } catch (cause) {
    const message = `Invalid request header: ${name}`;
    if (isHeaderName(name)) throw new AdminError("server", message);
    throw new AdminError("server", message, { cause });
  }
}

function appendMissingQuery(url: string, values: Values): string {
  const start = url.indexOf("?");
  const present = new URLSearchParams(start === -1 ? "" : url.slice(start + 1));
  const missing = Object.entries(values).filter(([name]) => !present.has(name));
  if (!missing.length) return url;
  return `${url}${start === -1 ? "?" : "&"}${new URLSearchParams(missing)}`;
}

export function createHttpTransport(opts: HttpOptions) {
  const fetcher = opts.fetch ?? ((...args) => globalThis.fetch(...args));
  const auth = authRequestParts(opts.auth);
  const authNames = new Set(Object.keys(auth.headers).map((name) => name.toLowerCase()));
  let recovering: Promise<boolean> | undefined;
  let generation = 0;

  function protectedHeader(name: string): boolean {
    const key = name.toLowerCase();
    return (
      opts.protectProtocolHeaders === true &&
      (authNames.has(key) ||
        key === "authorization" ||
        key === "proxy-authorization" ||
        key === "prefer" ||
        key === "range" ||
        key === "range-unit" ||
        key.startsWith("accept") ||
        key.startsWith("content-"))
    );
  }

  async function request(req: HttpRequest): Promise<Response> {
    let url: string;
    let init: RequestInit;
    try {
      throwIfAborted(req.signal);
      const extra = opts.headers
        ? await cancellable(Promise.resolve(opts.headers()), req.signal)
        : {};
      throwIfAborted(req.signal);
      const query = opts.query ? await cancellable(Promise.resolve(opts.query()), req.signal) : {};
      throwIfAborted(req.signal);
      const headers = new Headers({ Accept: req.accept ?? "application/json" });
      if (req.contentType !== undefined) setHeader(headers, "Content-Type", req.contentType);
      for (const [name, value] of Object.entries({ ...auth.headers, ...extra }))
        setHeader(headers, name, value);
      for (const values of [req.headers, req.metaHeaders]) {
        for (const [name, value] of Object.entries(values ?? {})) {
          if (!protectedHeader(name)) setHeader(headers, name, value);
        }
      }
      for (const [name, value] of Object.entries(req.markerHeaders ?? {}))
        setHeader(headers, name, value);
      if (req.body instanceof FormData || req.body instanceof URLSearchParams)
        headers.delete("Content-Type");
      url = appendMissingQuery(resolveUrl(req.url), { ...auth.query, ...query });
      init = {
        method: req.method,
        headers,
        credentials: opts.credentials ?? "include",
        ...(req.body !== undefined && { body: req.body }),
        ...(req.signal !== undefined && { signal: req.signal }),
      };
      throwIfAborted(req.signal);
    } catch (error) {
      throw notSent(error);
    }
    try {
      const body = req.body;
      if (req.onUploadProgress !== undefined && opts.fetch === undefined && trackableBody(body))
        return await sendTracked(url, { ...init, body }, req.onUploadProgress);
      return await fetcher(url, init);
    } catch (cause) {
      throw new AdminError("network", "Network request failed", { cause, delivery: "sent" });
    }
  }

  async function execute<T>(
    req: HttpRequest,
    receive: (response: Response) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const startedGeneration = generation;
      try {
        return await receive(await request(req));
      } catch (error) {
        if (
          attempt ||
          !(error instanceof AdminError) ||
          error.kind !== "unauthorized" ||
          error.delivery !== "answered" ||
          !opts.recover
        )
          throw error;
        throwIfAborted(req.signal);
        try {
          if (startedGeneration === generation) {
            recovering ??= Promise.resolve()
              .then(() => opts.recover!(error))
              .then((ok) => {
                if (ok) generation++;
                return ok;
              })
              .finally(() => {
                recovering = undefined;
              });
            if (!(await cancellable(recovering, req.signal))) throw error;
          }
        } catch (cause) {
          throwIfAborted(req.signal);
          if (cause === error) throw error;
          throw copyAdminError(error, { cause });
        }
      }
    }
    throw new AdminError("unauthorized", "Session recovery failed", { delivery: "answered" });
  }

  return { execute };
}
