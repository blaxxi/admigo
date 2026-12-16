import { webUrl } from "./location";

export type ImagePolicy =
  "block" | "link" | "same-origin" | "inline" | { readonly allow: readonly string[] };

export type ImageShow = "inline" | "link" | "none";

const INLINE_IMAGE = /^data:image\/(png|gif|jpe?g|webp|avif);/i;

export function imageShow(src: string, policy: ImagePolicy): ImageShow {
  if (policy === "block") return "none";
  if (INLINE_IMAGE.test(src)) return policy === "link" ? "none" : "inline";
  const url = webUrl(src, globalThis.location.href);
  if (url === undefined) return "none";
  if (policy === "inline") return "inline";
  if (policy === "link") return "link";
  if (url.origin === globalThis.location.origin) return "inline";
  return typeof policy === "object" && policy.allow.includes(url.hostname) ? "inline" : "link";
}

const ROOT_PATH = /^\/(?!\/)/;

export function pictureUrl(src: string, origin: string | undefined): string {
  return origin !== undefined && ROOT_PATH.test(src) ? `${origin}${src}` : src;
}
