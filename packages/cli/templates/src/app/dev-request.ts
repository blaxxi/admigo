export const DEV_REQUEST_HEADER = "x-admigo-dev";

export function devRequestHeaders(): Record<string, string> {
  return import.meta.env.DEV && import.meta.env.VITE_API_URL?.startsWith("/")
    ? { [DEV_REQUEST_HEADER]: "1" }
    : {};
}

export const devFetch: typeof fetch = (input, init) => {
  const request = new Request(
    input instanceof Request ? input : new URL(input, location.href),
    init,
  );
  if (new URL(request.url).origin === location.origin)
    for (const [name, value] of Object.entries(devRequestHeaders()))
      request.headers.set(name, value);
  return fetch(request);
};
