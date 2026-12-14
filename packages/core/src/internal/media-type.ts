export const JSON_MEDIA_TYPE = "application/json";
export const MULTIPART_MEDIA_TYPE = "multipart/form-data";
export const URLENCODED_MEDIA_TYPE = "application/x-www-form-urlencoded";
export const OCTET_STREAM_MEDIA_TYPE = "application/octet-stream";

const JSON_SUFFIX = "+json";
const TEXT_PREFIX = "text/";

export function mediaTypeOf(value: string): string {
  return (value.split(";")[0] ?? "").trim().toLowerCase();
}

export function isJsonMediaType(value: string): boolean {
  const mediaType = mediaTypeOf(value);
  return mediaType === JSON_MEDIA_TYPE || mediaType.endsWith(JSON_SUFFIX);
}

export function isTextualMediaType(value: string): boolean {
  return mediaTypeOf(value).startsWith(TEXT_PREFIX) || isJsonMediaType(value);
}
