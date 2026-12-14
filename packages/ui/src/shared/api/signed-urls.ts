import type { QueryClient } from "@tanstack/react-query";

const SIGNATURE =
  /^(?:x-amz-signature|x-goog-signature|signature|sig|token|expires|x-amz-expires|se)$/i;
const BASE = "http://admigo.invalid";

export function isSignedUrl(source: string): boolean {
  try {
    return [...new URL(source, BASE).searchParams.keys()].some((name) => SIGNATURE.test(name));
  } catch {
    return false;
  }
}

export function refreshSignedImages(client: QueryClient, root: Document = document): () => void {
  const refreshed = new Set<string>();
  const onError = (event: Event) => {
    const target = event.target;
    if (!(target instanceof HTMLImageElement)) return;
    const source = target.currentSrc || target.src;
    if (refreshed.has(source) || !isSignedUrl(source)) return;
    refreshed.add(source);
    void client.invalidateQueries({ type: "active" });
  };
  root.addEventListener("error", onError, true);
  return () => root.removeEventListener("error", onError, true);
}
