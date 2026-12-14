export interface RecordedRequest {
  method: string;
  url: string;
  headers: Headers;
  body: string;
}

export type Route = (req: Request) => Response | Promise<Response>;

export interface FakeFetch {
  fetch: typeof fetch;
  requests: RecordedRequest[];
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function fakeFetch(routes: Record<string, Route>): FakeFetch {
  const requests: RecordedRequest[] = [];
  const impl = async (
    input: Parameters<typeof fetch>[0],
    init?: RequestInit,
  ): Promise<Response> => {
    const req = new Request(input, init);
    requests.push({
      method: req.method,
      url: req.url,
      headers: req.headers,
      body: await req.clone().text(),
    });
    const route = Object.hasOwn(routes, `${req.method} ${req.url}`)
      ? routes[`${req.method} ${req.url}`]
      : undefined;
    if (!route) throw new Error(`No fake route for ${req.method} ${req.url}`);
    return route(req);
  };
  return { fetch: impl as typeof fetch, requests };
}
