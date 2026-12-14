import type { AdapterRequestOptions } from "../adapter/types.js";
import type { AdminErrorKind } from "../errors.js";
import { AdminError } from "../errors.js";
import { copyAdminError } from "../internal/copy-admin-error.js";
import { notSent } from "../internal/delivery.js";
import { isRecord } from "../primitives/value.js";
import { createHttpTransport, resolveUrl, throwIfAborted } from "../transport/http.js";
import type { HttpRequest } from "../transport/http.js";
import { graphqlError, responseError } from "./errors.js";
import type { TransportOptions } from "./types.js";

const HTTP_KINDS = new Map<number, AdminErrorKind>([
  [401, "unauthorized"],
  [403, "forbidden"],
  [404, "notFound"],
  [409, "conflict"],
  [422, "validation"],
]);

interface RequestDocument {
  readonly query: string;
  readonly variables: Readonly<Record<string, unknown>>;
  readonly mutation?: boolean;
  readonly aliases?: readonly string[];
}

export function transport(endpoint: string, options: TransportOptions) {
  const http = createHttpTransport(options);
  return async (document: RequestDocument, call?: AdapterRequestOptions) => {
    let request: HttpRequest;
    try {
      throwIfAborted(call?.signal);
      const headers: Record<string, string> = {};
      const meta = call?.meta?.["headers"];
      if (meta !== undefined) {
        if (!isRecord(meta)) throw new Error("meta.headers must contain strings");
        for (const [key, value] of Object.entries(meta)) {
          if (typeof value !== "string") throw new Error("meta.headers must contain strings");
          headers[key] = value;
        }
      }
      const url = new URL(resolveUrl(endpoint));
      url.hash = "";
      request = {
        method: "POST",
        url: url.href,
        accept: "application/graphql-response+json, application/json",
        contentType: "application/json",
        body: JSON.stringify({ query: document.query, variables: document.variables }),
        signal: call?.signal,
        metaHeaders: headers,
      };
    } catch (error) {
      throw notSent(error);
    }
    return http.execute(request, async (response) => {
      const contentType = response.headers.get("content-type")?.split(";")[0]?.trim();
      const graphqlBody =
        response.status === 400 &&
        (contentType === "application/graphql-response+json" || contentType === "application/json");
      if (!response.ok && !graphqlBody) {
        await response.body?.cancel().catch(() => undefined);
        throw new AdminError(
          HTTP_KINDS.get(response.status) ?? "server",
          `HTTP ${response.status}`,
          {
            status: response.status,
            delivery: [502, 504].includes(response.status) ? "sent" : "answered",
          },
        );
      }
      let text: string;
      try {
        text = await response.text();
      } catch (cause) {
        throw new AdminError("network", "Failed to read GraphQL response", {
          cause,
          delivery: "sent",
        });
      }
      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        throw responseError("GraphQL response is not JSON");
      }
      if (!isRecord(body)) throw responseError("GraphQL response is not an object");
      const errors = body["errors"];
      if (
        response.ok &&
        !document.mutation &&
        document.aliases &&
        Array.isArray(errors) &&
        errors.length > 0 &&
        isRecord(body["data"]) &&
        errors.every((entry) => {
          if (
            !isRecord(entry) ||
            typeof entry["message"] !== "string" ||
            !Array.isArray(entry["path"]) ||
            entry["path"].length !== 1 ||
            !isRecord(entry["extensions"])
          )
            return false;
          const alias = entry["path"][0];
          return (
            typeof alias === "string" &&
            document.aliases?.includes(alias) &&
            ["NOT_FOUND", "VALIDATION", "BAD_USER_INPUT"].includes(
              String(entry["extensions"]["code"]),
            )
          );
        })
      ) {
        return { data: body["data"], errors };
      }
      const error = graphqlError(errors);
      if (error) {
        if (response.status === 400)
          throw copyAdminError(error, { status: 400, delivery: "answered" });
        const partial =
          (isRecord(body["data"]) && Object.values(body["data"]).some((v) => v != null)) ||
          (Array.isArray(body["errors"]) &&
            body["errors"].some(
              (e) => isRecord(e) && Array.isArray(e["path"]) && e["path"].length > 1,
            ));
        throw document.mutation && partial ? copyAdminError(error, { delivery: "sent" }) : error;
      }
      if (!isRecord(body["data"])) throw responseError("GraphQL response has no data");
      if (!response.ok)
        throw new AdminError("server", `HTTP ${response.status}`, {
          status: response.status,
          delivery: "answered",
        });
      return { data: body["data"], errors: [] };
    });
  };
}
