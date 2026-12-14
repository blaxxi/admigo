import { InstallerError } from "../errors.js";
import type { ReadPermission } from "./load.js";

export function checkedUrl(input: string): URL {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new InstallerError("invalid_url", "Provide a valid HTTP or HTTPS backend URL.");
  }
  if (!["http:", "https:"].includes(url.protocol))
    throw new InstallerError("invalid_url", "Only HTTP and HTTPS URLs are supported");
  if (
    url.username ||
    url.password ||
    [...url.searchParams.keys()].some((name) =>
      /^(?:api[-_]?key|key|token|access[-_]?token|secret|sig|signature|password|authorization|auth|client[-_]?secret|x-(?:amz|goog)-(?:credential|signature|security-token))$/i.test(
        name,
      ),
    )
  )
    throw new InstallerError(
      "credentials_in_url",
      "Pass credentials through the auth integration, not the URL",
    );
  return url;
}

const SAME_ORIGIN_PATH = /^\/(?![/\\])[^\s?#\\]*$/;

export function isOriginPath(input: string): boolean {
  return SAME_ORIGIN_PATH.test(input);
}

export function checkedBaseUrl(input: string): string {
  if (!isOriginPath(input)) checkedUrl(input);
  return input;
}

export function apiUrl(baseUrl: string, adminUrl: string): URL {
  return isOriginPath(baseUrl) ? new URL(baseUrl, adminUrl) : new URL(baseUrl);
}

function hostnameOf(input: string | URL): string {
  return (typeof input === "string" ? new URL(input) : input).hostname.replace(/\.$/, "");
}

function isLoopbackUrl(input: string | URL): boolean {
  const hostname = hostnameOf(input);
  return (
    ["localhost", "[::1]"].includes(hostname) ||
    hostname.endsWith(".localhost") ||
    /^127(?:\.\d+){3}$/.test(hostname)
  );
}

export function isLocalUrl(input: string | URL): boolean {
  return isLoopbackUrl(input) || ["0.0.0.0", "host.docker.internal"].includes(hostnameOf(input));
}

export async function answers(input: string, permission: ReadPermission): Promise<boolean> {
  assertRead(input, permission);
  return fetch(input, {
    method: "HEAD",
    redirect: "manual",
    signal: AbortSignal.timeout(2000),
  }).then(
    () => true,
    () => false,
  );
}

export function assertRead(input: string, permission: ReadPermission) {
  const url = checkedUrl(input);
  if (!permission.allowRead)
    throw new InstallerError(
      "consent_required",
      "Read-only API access requires explicit consent (--allow-read)",
    );
  if (permission.origin && url.origin !== permission.origin)
    throw new InstallerError(
      "origin_mismatch",
      "Read-only request is outside the consented backend origin",
    );
  if (
    (permission.environment === "production" ||
      (!isLoopbackUrl(url) && permission.nonProductionOrigin !== url.origin)) &&
    !permission.allowProduction
  ) {
    throw new InstallerError(
      "production_consent_required",
      "Production or unclassified remote API access requires --allow-production. Only an origin classified by the user in the saved interactive interview is exempt.",
    );
  }
}

export async function getText(
  input: string,
  permission: ReadPermission,
): Promise<{ text: string; response: Response }> {
  assertRead(input, permission);
  const response = await fetch(input, {
    method: "GET",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: { Accept: "application/json, application/yaml, text/plain" },
  });
  if (!response.ok)
    throw new InstallerError(
      "backend_http_error",
      `Backend GET failed: HTTP ${response.status}. Check backend access and the requested endpoint.`,
    );
  if (Number(response.headers.get("content-length")) > 10_000_000) {
    await response.body?.cancel();
    throw new InstallerError("source_too_large", "Source exceeds the 10 MB limit");
  }
  if (!response.body) return { text: "", response };
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const chunks: string[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 10_000_000) {
        await reader.cancel();
        throw new InstallerError("source_too_large", "Source exceeds the 10 MB limit");
      }
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    return { text: chunks.join(""), response };
  } finally {
    reader.releaseLock();
  }
}

export function readOnlyFetch(permission: ReadPermission): typeof fetch {
  return async (input, init) => {
    const request = new Request(input, init);
    if (request.method !== "GET" && request.method !== "HEAD")
      throw new InstallerError("read_only_violation", `Read-only mode refused ${request.method}`);
    assertRead(request.url, permission);
    return fetch(request, {
      redirect: "error",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(15000)]),
    });
  };
}
