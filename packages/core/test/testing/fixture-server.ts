import { getResponse, http, HttpResponse, RequestHandler } from "msw";
import type { AnyHandler } from "msw";
import type { PlainRecord } from "../../src/model/index.js";
import { MAX_IDS_PER_REQUEST } from "../../src/internal/limits.js";

type ApiShape = "lumen" | "offset" | "plain" | "shape";

interface FixtureOptions {
  readonly baseUrl: string;
  readonly path: string;
  readonly records: readonly PlainRecord[];
  readonly shape: ApiShape;
  readonly nativeBulk?: boolean;
  readonly persistValidation?: boolean;
  readonly validation?: "header" | "query";
}

export function fixtureFetch(handlers: () => readonly AnyHandler[]): typeof fetch {
  return async (input, init) => {
    const request = new Request(input, init);
    const response = await getResponse(
      handlers().filter((handler) => handler instanceof RequestHandler),
      request,
    );
    if (response === undefined) throw new Error(`Unhandled fixture request: ${request.url}`);
    return response;
  };
}

function object(value: unknown): PlainRecord {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Expected an object");
  }
  return value as PlainRecord;
}

function integer(value: string | null, fallback: number, minimum: number): number {
  const number = value === null ? fallback : Number(value);
  if (!Number.isSafeInteger(number) || number < minimum) throw new Error("Invalid pagination");
  return number;
}

function guarded(run: () => Response | Promise<Response>): Promise<Response> {
  return Promise.resolve()
    .then(run)
    .catch((error: unknown) =>
      HttpResponse.json(
        {
          message: error instanceof Error ? error.message : String(error),
        },
        { status: 422 },
      ),
    );
}

function localized(raw: unknown): unknown {
  return typeof raw === "object" && raw !== null && !Array.isArray(raw) && "en" in raw
    ? raw.en
    : raw;
}

function contains(record: PlainRecord, field: string, terms: readonly string[]): boolean {
  const raw = record[field];
  const texts = typeof raw === "object" && raw !== null ? Object.values(raw) : [raw];
  return terms.some((term) =>
    texts.some((text) => String(text).toLowerCase().includes(term.toLowerCase())),
  );
}

function value(record: PlainRecord, field: string, shape: ApiShape): unknown {
  if (shape === "shape") {
    return field === "id"
      ? `${String(record["market"])}:${String(record["key"])}`
      : object(record["attributes"])[field];
  }
  if (shape === "lumen") return localized(record[field]);
  if (shape !== "offset") return record[field];
  if (field === "id") return record["key"];
  return object(record["attributes"])[field === "name" ? "label" : field];
}

function select(records: readonly PlainRecord[], params: URLSearchParams, shape: ApiShape) {
  const allowed =
    shape === "lumen"
      ? [
          "page",
          "per_page",
          "sort",
          "filter[id]",
          "filter[status]",
          "filter[category_id]",
          "filter[rating]",
          "filter[search]",
          "filter[name]",
          "filter[description]",
          "filter[tags][in]",
        ]
      : shape === "offset"
        ? ["offset", "limit", "sort_by", "sort_direction", "filter_id", "filter_status"]
        : ["page", "per_page", "sort", "id", "id_in", "status", "q"];
  if ([...params.keys()].some((key) => !allowed.includes(key)))
    throw new Error("Unknown query parameter");
  let found = [...records];
  const filterNames =
    shape === "lumen"
      ? [
          ["filter[id]", "id"],
          ["filter[status]", "status"],
          ["filter[category_id]", "category_id"],
          ["filter[rating]", "rating"],
        ]
      : shape === "offset"
        ? [
            ["filter_id", "id"],
            ["filter_status", "status"],
          ]
        : [
            ["id", "id"],
            ["id_in", "id"],
            ["status", "status"],
          ];
  for (const [parameter, field] of filterNames) {
    const filter = params.get(parameter!);
    if (filter === null) continue;
    const values = filter.split(shape === "offset" ? "|" : ",");
    if (field === "id" && values.length > MAX_IDS_PER_REQUEST)
      throw new Error("Too many ids in one request");
    found = found.filter((record) => values.includes(String(value(record, field!, shape))));
  }
  if (shape === "lumen") {
    const tagIds = params.get("filter[tags][in]")?.split(",");
    if (tagIds !== undefined)
      found = found.filter((record) =>
        (Array.isArray(record["tags"]) ? record["tags"] : []).some(
          (tag: unknown) =>
            typeof tag === "object" &&
            tag !== null &&
            "id" in tag &&
            tagIds.includes(String(tag.id)),
        ),
      );
    for (const field of ["name", "description"]) {
      const terms = params.get(`filter[${field}]`)?.split(",");
      if (terms !== undefined) found = found.filter((record) => contains(record, field, terms));
    }
  }
  const search = params.get(shape === "lumen" ? "filter[search]" : "q");
  if (search)
    found = found.filter((record) =>
      String(value(record, "name", shape))
        .toLowerCase()
        .includes(search.toLowerCase()),
    );
  const sort =
    shape === "offset"
      ? params.get("sort_by")
        ? [{ field: params.get("sort_by")!, descending: params.get("sort_direction") === "desc" }]
        : []
      : (params.get("sort")?.split(",") ?? []).map((field) => ({
          field: field.replace(/^-/, ""),
          descending: field.startsWith("-"),
        }));
  if (
    shape === "offset" &&
    params.has("sort_by") &&
    !["asc", "desc"].includes(params.get("sort_direction") ?? "")
  ) {
    throw new Error("sort_direction is required");
  }
  for (const rule of [...sort].reverse()) {
    if (
      !["id", "name", "price", "units_sold", "revenue", "created_at", "rating"].includes(rule.field)
    )
      throw new Error("Unsupported sort field");
    found.sort((a, b) => {
      const left = value(a, rule.field, shape) as string | number;
      const right = value(b, rule.field, shape) as string | number;
      const order = left < right ? -1 : left > right ? 1 : 0;
      return rule.descending ? -order : order;
    });
  }
  const size = integer(params.get(shape === "offset" ? "limit" : "per_page"), 25, 1);
  const page = integer(params.get("page"), 1, 1);
  const offset = shape === "offset" ? integer(params.get("offset"), 0, 0) : (page - 1) * size;
  return { rows: found.slice(offset, offset + size), total: found.length, page, size, offset };
}

function writeBody(raw: unknown, shape: ApiShape, create: boolean): PlainRecord {
  const body = object(raw);
  if (shape === "shape") {
    const attributes = object(body["attributes"]);
    if (create && typeof attributes["name"] !== "string") throw new Error("name is required");
    if (attributes["price_cents"] !== undefined)
      throw new Error("Price must use decimal wire encoding");
    if (
      attributes["price"] !== undefined &&
      (typeof attributes["price"] !== "string" || !/^\d+\.\d{2}$/.test(attributes["price"]))
    )
      throw new Error("Price must preserve two fraction digits");
    return body;
  }
  if (shape === "offset") {
    if (Object.keys(body).some((key) => key !== "attributes"))
      throw new Error("Expected an attributes envelope");
    const attributes = object(body["attributes"]);
    if (create && typeof attributes["label"] !== "string") throw new Error("label is required");
    return { attributes };
  }
  const name = shape === "lumen" ? localized(body["name"]) : body["name"];
  if (create && typeof name !== "string") throw new Error("name is required");
  if (shape === "lumen") {
    const allowed = ["name", "description", "price", "status", "category_id", "rating"];
    if (Object.keys(body).some((key) => !allowed.includes(key)))
      throw new Error("Unknown write field");
    if (
      create &&
      ["name", "price", "status", "category_id"].some((key) => body[key] === undefined)
    ) {
      throw new Error("Required product fields are missing");
    }
    if (body["price"] !== undefined && (typeof body["price"] !== "number" || body["price"] < 0)) {
      throw new Error("price must be a non-negative number");
    }
  }
  return body;
}

export function restFixture(options: FixtureOptions) {
  const { shape } = options;
  const idField = shape === "offset" ? "key" : "id";
  const records = new Map(
    options.records.map((record) => [String(value(record, "id", shape)), structuredClone(record)]),
  );
  const collection = options.baseUrl + options.path;
  let nextId = 10;
  let failure: "validation" | "bulk" | undefined;
  let bulkRequests = 0;
  const fixtureIds = options.records.map((record) => {
    const id = value(record, "id", shape);
    if (typeof id !== "string" && typeof id !== "number") throw new Error("Invalid fixture id");
    return id;
  });
  const wrap = (record: PlainRecord) =>
    shape === "offset" ? { result: record } : { data: record };
  const missing = () => HttpResponse.json({ message: "Record not found" }, { status: 404 });
  const queryValidation = options.validation === "query" || shape === "offset";
  const isValidation = (request: Request) =>
    queryValidation
      ? new URL(request.url).searchParams.get("dry_run") === "1"
      : request.headers.get("Precognition")?.toLowerCase() === "true";
  const validated = () =>
    new HttpResponse(null, {
      status: 204,
      headers: queryValidation ? { "X-Validated": "true" } : { "Precognition-Success": "true" },
    });
  const save = (id: string, patch: PlainRecord) => {
    const previous = records.get(id);
    if (previous === undefined) throw new Error("Record not found");
    const updated =
      shape === "offset" || shape === "shape"
        ? {
            ...previous,
            attributes: { ...object(previous["attributes"]), ...object(patch["attributes"]) },
          }
        : {
            ...previous,
            ...patch,
            ...(shape === "lumen" &&
              patch["name"] !== undefined && { display_name: localized(patch["name"]) }),
          };
    records.set(id, updated);
    return updated;
  };
  const handlers = [
    http.get(collection, ({ request }) =>
      guarded(() => {
        const result = select([...records.values()], new URL(request.url).searchParams, shape);
        if (shape === "shape") {
          const included: unknown[] = [];
          const entries = result.rows.map((record) => {
            const attributes = object(record["attributes"]);
            const owner = attributes["owner"];
            if (owner === null || owner === undefined) return record;
            const relation = object(owner);
            included.push({
              type: relation["type"],
              id: relation["id"],
              record: relation["record"],
            });
            return {
              ...record,
              attributes: { ...attributes, owner: { type: relation["type"], id: relation["id"] } },
            };
          });
          const next =
            result.offset + result.size < result.total
              ? `<${collection}?page=${result.page + 1}&per_page=${result.size}>; rel="next"`
              : "";
          return HttpResponse.json(
            { collection: { entries, included } },
            { headers: { "X-Total-Count": String(result.total), ...(next && { Link: next }) } },
          );
        }
        if (shape === "offset")
          return HttpResponse.json({ results: result.rows, count: result.total });
        if (shape === "plain") return HttpResponse.json({ data: result.rows, total: result.total });
        return HttpResponse.json({
          data: result.rows,
          links: {
            first: collection + "?page=1",
            last: collection + "?page=" + Math.ceil(result.total / result.size),
            prev: null,
            next: null,
          },
          meta: {
            current_page: result.page,
            from: result.rows.length > 0 ? result.offset + 1 : null,
            last_page: Math.max(1, Math.ceil(result.total / result.size)),
            links: [],
            path: collection,
            per_page: result.size,
            to: result.rows.length > 0 ? result.offset + result.rows.length : null,
            total: result.total,
          },
        });
      }),
    ),
    http.get(`${collection}/:id`, ({ params }) => {
      const record = records.get(String(params["id"]));
      return record === undefined ? missing() : HttpResponse.json(wrap(record));
    }),
    http.post(collection, ({ request }) =>
      guarded(async () => {
        const body = writeBody(await request.json(), shape, true);
        if (isValidation(request) && !options.persistValidation) return validated();
        const key = nextId++;
        const id = shape === "offset" ? `w-${key}` : shape === "shape" ? `PT:${key}` : key;
        const record = {
          ...(shape === "lumen" && {
            display_name: localized(body["name"]),
            units_sold: 0,
            revenue: 0,
            rating: null,
            image_url: null,
            images: [],
            tags: [],
            created_at: "2026-01-01T00:00:00Z",
            updated_at: "2026-01-01T00:00:00Z",
            category: { id: 1, name: "Lighting", parent_id: null },
            meta: { rules: { status: { enumValues: ["draft", "active", "archived"] } } },
          }),
          ...body,
          ...(shape === "shape" ? { market: "PT", key } : { [idField]: id }),
        };
        records.set(String(id), record);
        return isValidation(request)
          ? validated()
          : HttpResponse.json(wrap(record), { status: 201 });
      }),
    ),
    http.put(`${collection}/:id`, ({ request, params }) =>
      guarded(async () => {
        const id = String(params["id"]);
        if (!records.has(id)) return missing();
        if (failure === "validation") {
          failure = undefined;
          return HttpResponse.json({ errors: { name: ["Name is required"] } }, { status: 422 });
        }
        if (failure === "bulk") {
          bulkRequests += 1;
          if (bulkRequests === 3) failure = undefined;
          if (id === String(fixtureIds[1])) {
            return HttpResponse.json(
              { errors: { name: ["Cannot update this record"] } },
              { status: 422 },
            );
          }
          if (id === String(fixtureIds[2])) {
            return HttpResponse.json({ message: "Upstream response lost" }, { status: 504 });
          }
        }
        const body = writeBody(await request.json(), shape, false);
        if (isValidation(request) && !options.persistValidation) return validated();
        const updated = save(id, body);
        return isValidation(request) ? validated() : HttpResponse.json(wrap(updated));
      }),
    ),
    http.delete(`${collection}/:id`, ({ params }) => {
      if (!records.delete(String(params["id"]))) return missing();
      return new HttpResponse(null, { status: 204 });
    }),
  ];
  if (options.nativeBulk) {
    for (const kind of ["update", "delete"] as const) {
      handlers.push(
        http.post(`${collection}/bulk-${kind}`, ({ request }) =>
          guarded(async () => {
            const body = object(await request.json());
            if (failure === "bulk" && kind === "update") {
              failure = undefined;
              save(String(fixtureIds[0]), writeBody(body["data"], shape, false));
              return HttpResponse.json({
                succeeded: [fixtureIds[0]],
                failed: [{ id: fixtureIds[1], message: "Cannot update this record", status: 422 }],
              });
            }
            const selection = object(body["selection"]);
            const excluded = selection["except"];
            const filter = selection["filter"];
            const params = new URLSearchParams();
            if (filter !== undefined) {
              for (const [key, value] of Object.entries(object(filter)))
                params.set(shape === "lumen" ? `filter[${key}]` : key, String(value));
            }
            const ids =
              selection["ids"] ??
              select([...records.values()], params, shape)
                .rows.map((record) => value(record, "id", shape))
                .filter(
                  (id) =>
                    !Array.isArray(excluded) ||
                    !excluded.some((other) => String(other) === String(id)),
                );
            if (!Array.isArray(ids)) throw new Error("Explicit ids are required");
            const succeeded: unknown[] = [];
            const failed: { id: unknown; message: string; status: number }[] = [];
            for (const id of ids) {
              if (!records.has(String(id)))
                failed.push({ id, message: "Record not found", status: 404 });
              else {
                if (kind === "update") save(String(id), writeBody(body["data"], shape, false));
                else records.delete(String(id));
                succeeded.push(id);
              }
            }
            return HttpResponse.json({ succeeded, failed });
          }),
        ),
      );
    }
  }
  return {
    handlers,
    observeState: () => [...records.values()],
    failures: {
      validation: {
        prepare() {
          failure = "validation";
        },
        data: { name: "" },
        fields: { name: ["Name is required"] },
      },
      bulk: {
        prepare() {
          failure = "bulk";
          bulkRequests = 0;
        },
        succeeded: fixtureIds.slice(0, 1),
        failed: fixtureIds.slice(1, 2),
        unconfirmed: fixtureIds.slice(2, 3),
      },
    },
  };
}
