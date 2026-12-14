import { delay, http, HttpResponse } from "msw";
import type { PlainRecord } from "../../src/model/index.js";
import spec from "../fixtures/teamflow.postgrest.json" with { type: "json" };

export const BASE = "https://postgrest-contract.test";
export const RECORDS: readonly PlainRecord[] = [
  {
    id: "p1",
    name: "Amber",
    avatar_url: null,
    locale: "en-US",
    timezone: "Europe/Lisbon",
    phones: ["111", "112"],
    socials: [{ url: "https://amber.test", kind: "web" }],
    created_at: "2026-10-01T00:00:00Z",
  },
  {
    id: "p2",
    name: "Birch",
    avatar_url: "https://birch.test/avatar",
    locale: "fr-FR",
    timezone: "Europe/Paris",
    phones: ["222"],
    socials: { website: "https://birch.test" },
    created_at: "2026-10-02T00:00:00Z",
  },
  {
    id: "p3",
    name: "Cedar",
    avatar_url: "https://cedar.test/avatar",
    locale: "en-US",
    timezone: "Europe/London",
    phones: [],
    socials: [],
    created_at: "2026-10-03T00:00:00Z",
  },
];

function match(actual: unknown, expression: string): boolean {
  if (expression.startsWith("not.")) return !match(actual, expression.slice(4));
  const dot = expression.indexOf(".");
  const op = expression.slice(0, dot),
    value = expression.slice(dot + 1);
  if (op === "is") return value === "null" ? actual === null : actual === (value === "true");
  if (op === "in") {
    const options: unknown[] = JSON.parse(`[${value.slice(1, -1)}]`);
    if (options.length > 100) throw new Error("Too many IDs");
    return options.map(String).includes(String(actual));
  }
  if (op === "cs") {
    const expected: unknown[] = JSON.parse(`[${value.slice(1, -1)}]`);
    return Array.isArray(actual) && expected.every((item) => actual.includes(item));
  }
  if (op === "eq" || op === "neq") {
    const expected = value.startsWith("{") ? JSON.parse(`[${value.slice(1, -1)}]`) : value;
    const same = JSON.stringify(actual) === JSON.stringify(expected);
    return op === "eq" ? same : !same;
  }
  if (actual === null) return false;
  if (op === "imatch" || op === "match")
    return new RegExp(value, op === "imatch" ? "i" : "").test(String(actual));
  if (/^(wfts|plfts|phfts|fts)/.test(op))
    return value
      .toLowerCase()
      .split(/\s+/)
      .every((word) => String(actual).toLowerCase().includes(word));
  const left = String(actual);
  if (op === "lt") return left < value;
  if (op === "lte") return left <= value;
  if (op === "gt") return left > value;
  if (op === "gte") return left >= value;
  throw new Error(`Unsupported mock operator ${op}`);
}

export function postgrestFixture() {
  let records = structuredClone(RECORDS) as PlainRecord[];
  let validation = false,
    partial = false,
    block = false;
  let token = "valid",
    recoveries = 0,
    requests = 0;
  let sent: () => void = () => undefined;
  let dispatched = Promise.resolve();
  const columns = new Set(Object.keys(spec.definitions.profiles.properties));
  const message = 'violates check constraint "profiles_name_check"';
  const reject = () =>
    HttpResponse.json({ code: "23514", message, details: null, hint: null }, { status: 422 });
  const response = (rows: readonly PlainRecord[], count: number) =>
    HttpResponse.json(rows, {
      headers: { "Content-Range": rows.length ? `0-${rows.length - 1}/${count}` : `*/${count}` },
    });
  const handlers = [
    http.all(`${BASE}/profiles`, async ({ request }) => {
      requests++;
      if (block) {
        block = false;
        sent();
        await new Promise<void>((resolve) =>
          request.signal.addEventListener("abort", () => resolve(), { once: true }),
        );
        return HttpResponse.error();
      }
      if (request.headers.get("Authorization") !== "Bearer valid") {
        await delay(10);
        return HttpResponse.json({ code: "PGRST301", message: "Expired" }, { status: 401 });
      }
      const params = new URL(request.url).searchParams;
      const filters = [...params].filter(
        ([name]) => !["select", "limit", "offset", "order"].includes(name),
      );
      if (filters.some(([field]) => !columns.has(field)))
        return HttpResponse.json({ code: "PGRST100", message: "Unknown column" }, { status: 400 });
      let selected = records.filter((record) =>
        filters.every(([field, expression]) => match(record[field], expression)),
      );
      if (request.method === "GET") {
        for (const sort of (params.get("order") ?? "").split(",").filter(Boolean).reverse()) {
          const [field, dir] = sort.split(".");
          selected = selected.toSorted(
            (a, b) =>
              String(a[field!]).localeCompare(String(b[field!])) * (dir === "desc" ? -1 : 1),
          );
        }
        const count = selected.length;
        const offset = Number(params.get("offset") ?? 0);
        const limit = Math.min(Number(params.get("limit") ?? 100), 3);
        return response(selected.slice(offset, offset + limit), count);
      }
      if (!request.headers.get("Prefer")?.includes("return=representation"))
        return new HttpResponse(null, { status: 204 });
      if (request.method === "POST") {
        const data = (await request.json()) as PlainRecord;
        const row = { ...RECORDS[0], ...data, id: "p4" };
        records.push(row);
        return response([row], 1);
      }
      const maximum = /max-affected=(\d+)/.exec(request.headers.get("Prefer") ?? "");
      if (maximum && selected.length > Number(maximum[1]))
        return HttpResponse.json(
          { code: "PGRST124", message: "Too many affected rows" },
          { status: 400 },
        );
      if (request.method === "PATCH") {
        if (validation) {
          validation = false;
          return reject();
        }
        if (partial && selected.some((r) => r["id"] === "p2")) return reject();
        if (partial && selected.some((r) => r["id"] === "p3")) {
          partial = false;
          return HttpResponse.error();
        }
        const data = (await request.json()) as PlainRecord;
        for (const row of selected) Object.assign(row, data);
      } else if (request.method === "DELETE")
        records = records.filter((row) => !selected.includes(row));
      else return new HttpResponse(null, { status: 405 });
      if (params.get("select") === "id") selected = selected.map((row) => ({ id: row["id"] }));
      return response(selected, selected.length);
    }),
  ];
  return {
    handlers,
    observeState: () => structuredClone(records),
    headers: () => ({ Authorization: `Bearer ${token}` }),
    recover: async () => {
      recoveries++;
      await delay(20);
      token = "valid";
      return true;
    },
    failures: {
      validation: {
        prepare: () => {
          validation = true;
        },
        data: { name: "" },
        fields: { name: [message] },
      },
      bulk: {
        prepare: () => {
          partial = true;
        },
        succeeded: ["p1"],
        failed: ["p2"],
        unconfirmed: ["p3"],
      },
      unauthorized: {
        prepare: () => {
          token = "expired";
        },
        recoveries: () => recoveries,
      },
      abort: {
        prepare: () => {
          block = true;
          dispatched = new Promise((resolve) => {
            sent = resolve;
          });
        },
        sent: () => dispatched,
        requests: () => requests,
      },
    },
  };
}
