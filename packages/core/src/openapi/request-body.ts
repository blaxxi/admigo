import { isPlainObject } from "es-toolkit/predicate";
import { AdminError } from "../errors.js";
import type { OperationDef } from "../model/index.js";
import { DEFAULT_FORM_ENCODING } from "./conventions.js";
import type { FormEncoding, MethodOverride, RestQueryMapping } from "./mapping-types.js";
import {
  JSON_MEDIA_TYPE,
  MULTIPART_MEDIA_TYPE,
  OCTET_STREAM_MEDIA_TYPE,
  URLENCODED_MEDIA_TYPE,
  isJsonMediaType,
  mediaTypeOf,
} from "../internal/media-type.js";
import { hasBinary, toFormData } from "./multipart.js";
import { toUrlSearchParams } from "./urlencoded.js";

type BodyEncoding = "json" | "multipart" | "urlencoded" | "binary";

export type RequestBody = string | FormData | URLSearchParams | Blob;

export interface WriteSettings {
  readonly methodOverride: MethodOverride | undefined;
  readonly form: FormEncoding;
}

interface EncodedBody {
  method: string;
  body: RequestBody;
  contentType?: string;
  headers?: Readonly<Record<string, string>>;
}

const OVERRIDABLE_METHODS = new Set(["PUT", "PATCH"]);
const OVERRIDE_TRANSPORT_METHOD = "POST";

function toJson(body: unknown): string {
  try {
    return JSON.stringify(body);
  } catch (cause) {
    throw new AdminError("server", "Request body is not JSON serializable", { cause });
  }
}

function requireRecordBody(body: unknown): Record<string, unknown> {
  if (!isPlainObject(body)) throw new AdminError("server", "Form bodies must be an object");
  return body;
}

function requireBlobBody(body: unknown): Blob {
  if (!(body instanceof Blob))
    throw new AdminError("server", "This operation expects a binary body");
  return body;
}

function declaresOnly(mediaTypes: readonly string[], mediaType: string): boolean {
  return mediaTypes.length > 0 && mediaTypes.every((type) => type === mediaType);
}

export function writeSettings(mapping: RestQueryMapping): WriteSettings {
  const writes = mapping.writes;
  return {
    methodOverride:
      writes?.multipartUpdate === "methodOverride" ? writes.methodOverride : undefined,
    form: writes?.form ?? DEFAULT_FORM_ENCODING,
  };
}

function multipartBody(
  method: string,
  data: Record<string, unknown>,
  settings: WriteSettings,
): EncodedBody {
  const override = settings.methodOverride;
  if (override === undefined || !OVERRIDABLE_METHODS.has(method)) {
    return { method, body: toFormData(data, settings.form) };
  }
  const { field, header } = override;
  return {
    method: OVERRIDE_TRANSPORT_METHOD,
    body: toFormData(field === undefined ? data : { ...data, [field]: method }, settings.form),
    ...(header !== undefined && { headers: { [header]: method } }),
  };
}

function encodingFor(contentTypes: readonly string[], binary: boolean): BodyEncoding {
  const mediaTypes = contentTypes.map(mediaTypeOf);
  if (declaresOnly(mediaTypes, OCTET_STREAM_MEDIA_TYPE)) return "binary";
  if (declaresOnly(mediaTypes, URLENCODED_MEDIA_TYPE)) return "urlencoded";
  if (binary) return "multipart";
  if (contentTypes.some(isJsonMediaType)) return "json";
  if (mediaTypes.includes(URLENCODED_MEDIA_TYPE)) return "urlencoded";
  return mediaTypes.includes(MULTIPART_MEDIA_TYPE) ? "multipart" : "json";
}

function encode(
  encoding: BodyEncoding,
  method: string,
  body: unknown,
  settings: WriteSettings,
): EncodedBody {
  switch (encoding) {
    case "json":
      return { method, body: toJson(body), contentType: JSON_MEDIA_TYPE };
    case "multipart":
      return multipartBody(method, requireRecordBody(body), settings);
    case "urlencoded":
      return { method, body: toUrlSearchParams(requireRecordBody(body), settings.form) };
    case "binary":
      return { method, body: requireBlobBody(body), contentType: OCTET_STREAM_MEDIA_TYPE };
  }
}

export function encodeWrite(method: string, data: unknown, settings: WriteSettings): EncodedBody {
  return encode(hasBinary(data) ? "multipart" : "json", method, data, settings);
}

export function encodeInvokeBody(
  op: OperationDef,
  body: unknown,
  settings: WriteSettings,
): EncodedBody {
  const encoding = encodingFor(op.body?.contentTypes ?? [], hasBinary(body));
  return encode(encoding, op.method.toUpperCase(), body, settings);
}
