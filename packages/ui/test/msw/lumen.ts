import { getResponse, http, HttpResponse } from "msw";
import type { RequestHandler } from "msw";
import { tracked } from "../settled";

export const LUMEN_BASE_URL = "http://lumen.test/api";
const DEFAULT_PER_PAGE = 25;

export type LumenRecord = Readonly<Record<string, unknown>>;

function collection(resource: string): string {
  return `${LUMEN_BASE_URL}/${resource}`;
}

function member(resource: string): string {
  return `${LUMEN_BASE_URL}/${resource}/:id`;
}

export function lumenFetch(handlers: readonly RequestHandler[]): typeof fetch {
  return tracked(async (input, init) => {
    const request = new Request(input, init);
    const response = await getResponse([...handlers], request);
    if (response === undefined) {
      throw new Error(`Unhandled ${request.method} ${request.url}`);
    }
    if (response.type === "error") {
      throw new TypeError("Failed to fetch");
    }
    return response;
  });
}

export const lumen = {
  list: (
    resource: string,
    records: readonly LumenRecord[],
    hold: (page: number) => Promise<void> = async () => undefined,
  ) =>
    http.get(collection(resource), async ({ request }) => {
      const params = new URL(request.url).searchParams;
      const page = Number(params.get("page") ?? 1);
      await hold(page);
      const perPage = Number(params.get("per_page") ?? DEFAULT_PER_PAGE);
      const data = records.slice((page - 1) * perPage, page * perPage);
      return HttpResponse.json({ data, meta: { total: records.length } });
    }),
  record: (resource: string, record: () => LumenRecord) =>
    http.get(member(resource), () => HttpResponse.json({ data: record() })),
  create: (resource: string, record: LumenRecord) =>
    http.post(collection(resource), () => HttpResponse.json({ data: record }, { status: 201 })),
  update: (resource: string, answer: () => Promise<LumenRecord>) =>
    http.put(member(resource), async () => HttpResponse.json({ data: await answer() })),
  rejectUpdate: (resource: string, status: number, body: LumenRecord) =>
    http.put(member(resource), () => HttpResponse.json(body, { status })),
  dropUpdate: (resource: string) => http.put(member(resource), () => HttpResponse.error()),
  remove: (resource: string) =>
    http.delete(member(resource), () => new HttpResponse(null, { status: 204 })),
  failList: (resource: string, status: number, onRequest: () => void = () => undefined) =>
    http.get(collection(resource), () => {
      onRequest();
      return HttpResponse.json({ message: "Failed" }, { status });
    }),
  dropList: (resource: string, onRequest: () => void = () => undefined) =>
    http.get(collection(resource), () => {
      onRequest();
      return HttpResponse.error();
    }),
};
