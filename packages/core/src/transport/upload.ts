import { abortRejection } from "../internal/abort-error.js";

export type UploadProgress = (loaded: number, total: number) => void;

type TrackedBody = Exclude<BodyInit, ReadableStream>;

const NULL_BODY_STATUSES: ReadonlySet<number> = new Set([204, 205, 304]);
const FIRST_STATUS = 200;
const LAST_STATUS = 599;

function responseHeaders(raw: string): Headers {
  const headers = new Headers();
  for (const line of raw.split(/\r?\n/)) {
    const colon = line.indexOf(":");
    if (colon > 0) headers.append(line.slice(0, colon).trim(), line.slice(colon + 1).trim());
  }
  return headers;
}

function answer(xhr: XMLHttpRequest): Response {
  const body: unknown = xhr.response;
  return new Response(
    NULL_BODY_STATUSES.has(xhr.status) || !(body instanceof ArrayBuffer) ? null : body,
    {
      status: xhr.status,
      statusText: xhr.statusText,
      headers: responseHeaders(xhr.getAllResponseHeaders()),
    },
  );
}

export function trackableBody(body: BodyInit | undefined): body is TrackedBody {
  return (
    body !== undefined &&
    !(body instanceof ReadableStream) &&
    typeof globalThis.XMLHttpRequest === "function"
  );
}

export function sendTracked(
  url: string,
  init: RequestInit & { readonly body: TrackedBody },
  onProgress: UploadProgress,
): Promise<Response> {
  return new Promise((resolve, reject) => {
    const signal = init.signal ?? undefined;
    if (signal?.aborted === true) {
      reject(abortRejection());
      return;
    }
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    const settle = (done: () => void) => {
      signal?.removeEventListener("abort", abort);
      done();
    };
    xhr.open(init.method ?? "GET", url);
    xhr.responseType = "arraybuffer";
    xhr.withCredentials = init.credentials === "include";
    new Headers(init.headers).forEach((value, name) => xhr.setRequestHeader(name, value));
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded, event.total);
    };
    xhr.onload = () =>
      settle(() =>
        xhr.status < FIRST_STATUS || xhr.status > LAST_STATUS
          ? reject(new TypeError("Network request failed"))
          : resolve(answer(xhr)),
      );
    xhr.onerror = () => settle(() => reject(new TypeError("Network request failed")));
    xhr.ontimeout = xhr.onerror;
    xhr.onabort = () => settle(() => reject(abortRejection()));
    signal?.addEventListener("abort", abort, { once: true });
    xhr.send(init.body);
  });
}
