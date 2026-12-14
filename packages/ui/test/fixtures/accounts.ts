import { createAdmin, resolveConfig } from "@admigo/core";
import type { Admin, ConfigOverrides } from "@admigo/core";
import { createRestAdapter, introspectOpenApi } from "@admigo/core/openapi";
import { http, HttpResponse } from "msw";
import type { RequestHandler } from "msw";
import { lumenFetch } from "../msw/lumen";

export const ACCOUNTS_URL = "http://accounts.test/api";
export const ACCOUNT_ID = "acc_1";
const SPEC_URL = "http://accounts.test/openapi.json";

const ID = { name: "id", in: "path", required: true, schema: { type: "string" } };
const MICROS = { type: "string", pattern: "^-?\\d+$" };
const json = (schema: unknown) => ({ content: { "application/json": { schema } } });
const ok = (schema: unknown) => ({ "200": { description: "ok", ...json(schema) } });
const ACCOUNT = { $ref: "#/components/schemas/Account" };
const REQUEST = { $ref: "#/components/schemas/AccessRequest" };
const page = (items: unknown) => ({
  type: "object",
  properties: { items: { type: "array", items }, total: { type: "integer" } },
});

const SPEC = {
  openapi: "3.1.0",
  info: { title: "Accounts", version: "1" },
  paths: {
    "/accounts": {
      get: { operationId: "listAccounts", responses: ok(page(ACCOUNT)) },
      post: {
        operationId: "createAccount",
        requestBody: {
          required: true,
          ...json({
            type: "object",
            required: ["company", "email"],
            properties: { company: { type: "string" }, email: { type: "string" } },
          }),
        },
        responses: {
          "201": {
            description: "ok",
            ...json({
              allOf: [ACCOUNT, { type: "object", properties: { inviteSent: { type: "boolean" } } }],
            }),
          },
        },
      },
    },
    "/accounts/{id}": {
      get: { operationId: "getAccount", parameters: [ID], responses: ok(ACCOUNT) },
    },
    "/accounts/{id}/invite": {
      post: {
        operationId: "inviteAccount",
        parameters: [ID],
        responses: { "204": { description: "ok" } },
      },
    },
    "/accounts/{id}/adjustments": {
      post: {
        operationId: "adjustAccount",
        parameters: [ID],
        requestBody: {
          required: true,
          ...json({
            type: "object",
            required: ["deltaMicros", "note", "kind"],
            properties: {
              deltaMicros: { type: "string", pattern: "^-?[1-9][0-9]{0,14}$" },
              note: { type: "string", minLength: 3 },
              kind: { type: "string", enum: ["adjustment", "refund"] },
              reference: { type: "string" },
            },
          }),
        },
        responses: {
          "201": {
            description: "ok",
            ...json({ type: "object", properties: { creditMicros: MICROS } }),
          },
        },
      },
    },
    "/accounts/{id}/entries": {
      get: {
        operationId: "listAccountEntries",
        parameters: [ID, { name: "reference", in: "query", schema: { type: "string" } }],
        responses: ok(page({ $ref: "#/components/schemas/Entry" })),
      },
    },
    "/accounts/{id}/tokens": {
      get: {
        operationId: "listAccountTokens",
        parameters: [ID],
        responses: ok(page({ $ref: "#/components/schemas/Token" })),
      },
      post: {
        operationId: "issueAccountToken",
        parameters: [ID],
        requestBody: {
          required: true,
          ...json({ type: "object", required: ["name"], properties: { name: { type: "string" } } }),
        },
        responses: { "201": { description: "ok" } },
      },
    },
    "/accounts/{id}/plans/{plan}": {
      put: {
        operationId: "setAccountPlan",
        parameters: [ID, { name: "plan", in: "path", required: true, schema: { type: "string" } }],
        requestBody: {
          required: true,
          ...json({ type: "object", properties: { limit: { type: "integer" } } }),
        },
        responses: { "200": { description: "ok" } },
      },
      delete: {
        operationId: "removeAccountPlan",
        parameters: [ID, { name: "plan", in: "path", required: true, schema: { type: "string" } }],
        responses: { "204": { description: "ok" } },
      },
    },
    "/requests": { get: { operationId: "listRequests", responses: ok(page(REQUEST)) } },
    "/requests/{id}/approve": {
      post: { operationId: "approveRequest", parameters: [ID], responses: ok(REQUEST) },
    },
    "/requests/{id}/reject": {
      post: { operationId: "rejectRequest", parameters: [ID], responses: ok(REQUEST) },
    },
  },
  components: {
    schemas: {
      Account: {
        type: "object",
        required: ["id", "company"],
        properties: {
          id: { type: "string" },
          company: { type: "string" },
          email: { type: "string" },
          creditMicros: MICROS,
          tokens: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                name: { type: "string" },
                revokedAt: { type: ["string", "null"], format: "date-time" },
              },
            },
          },
          plans: {
            type: "array",
            items: {
              type: "object",
              properties: { plan: { type: "string" }, limit: { type: "integer" } },
            },
          },
        },
      },
      Token: {
        type: "object",
        required: ["id", "name"],
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          revokedAt: { type: ["string", "null"], format: "date-time" },
        },
      },
      Entry: {
        type: "object",
        properties: {
          id: { type: "string" },
          deltaMicros: MICROS,
          note: { type: "string" },
          reference: { type: "string" },
        },
      },
      AccessRequest: {
        type: "object",
        properties: {
          id: { type: "string" },
          accountId: { type: "string" },
          company: { type: "string" },
          plan: { type: "string" },
          status: { type: "string", enum: ["pending", "approved"] },
        },
      },
    },
  },
};

export type Row = Record<string, unknown>;

export const PENDING_REQUEST = {
  id: "req_1",
  accountId: ACCOUNT_ID,
  company: "Acme",
  plan: "pro",
  status: "pending",
};

export interface AccountsState {
  account: Row;
  readonly entries: Row[];
  readonly sent: Row[];
  readonly lookups: string[];
  readonly invites: string[];
  readonly plans: Row[];
  created: Row;
}

export function accountsState(account: Row = {}): AccountsState {
  return {
    account: {
      id: ACCOUNT_ID,
      company: "Acme",
      email: "ops@acme.test",
      creditMicros: "1000000",
      tokens: [],
      plans: [],
      ...account,
    },
    entries: [],
    sent: [],
    lookups: [],
    invites: [],
    plans: [],
    created: {},
  };
}

export function accountHandlers(
  state: AccountsState,
  adjust?: (body: Row) => Response | undefined,
): RequestHandler[] {
  return [
    http.get(`${ACCOUNTS_URL}/accounts`, () =>
      HttpResponse.json({ items: [state.account], total: 1 }),
    ),
    http.get(`${ACCOUNTS_URL}/accounts/:id`, () => HttpResponse.json(state.account)),
    http.post(`${ACCOUNTS_URL}/accounts`, async ({ request }) => {
      const body = (await request.json()) as Row;
      state.account = { ...state.account, ...body };
      return HttpResponse.json({ ...state.account, ...state.created }, { status: 201 });
    }),
    http.get(`${ACCOUNTS_URL}/requests`, () =>
      HttpResponse.json({ items: [PENDING_REQUEST], total: 1 }),
    ),
    http.post(`${ACCOUNTS_URL}/requests/:id/approve`, () =>
      HttpResponse.json({ ...PENDING_REQUEST, status: "approved" }),
    ),
    http.delete(`${ACCOUNTS_URL}/accounts/:id/plans/:plan`, ({ params }) => {
      state.plans.push({ plan: params["plan"], removed: true });
      return new HttpResponse(null, { status: 204 });
    }),
    http.put(`${ACCOUNTS_URL}/accounts/:id/plans/:plan`, async ({ params, request }) => {
      state.plans.push({ plan: params["plan"], body: await request.json() });
      return HttpResponse.json({});
    }),
    http.post(`${ACCOUNTS_URL}/accounts/:id/invite`, ({ params }) => {
      state.invites.push(String(params["id"]));
      return new HttpResponse(null, { status: 204 });
    }),
    http.get(`${ACCOUNTS_URL}/accounts/:id/tokens`, () => {
      const items = state.account["tokens"];
      return HttpResponse.json({ items, total: Array.isArray(items) ? items.length : 0 });
    }),
    http.post(`${ACCOUNTS_URL}/accounts/:id/tokens`, async ({ request }) => {
      const body = (await request.json()) as Row;
      const held = state.account["tokens"];
      const token = { id: `k${String(Date.now())}`, revokedAt: null, ...body };
      state.account = { ...state.account, tokens: [...(Array.isArray(held) ? held : []), token] };
      return HttpResponse.json(token, { status: 201 });
    }),
    http.get(`${ACCOUNTS_URL}/accounts/:id/entries`, ({ request }) => {
      const ref = new URL(request.url).searchParams.get("reference") ?? "";
      state.lookups.push(ref);
      const items = state.entries.filter((entry) => entry["reference"] === ref);
      return HttpResponse.json({ items, total: items.length });
    }),
    http.post(`${ACCOUNTS_URL}/accounts/:id/adjustments`, async ({ request }) => {
      const body = (await request.json()) as Row;
      state.sent.push(body);
      const own = adjust?.(body);
      if (own !== undefined) return own;
      const balance =
        BigInt(String(state.account["creditMicros"])) + BigInt(String(body["deltaMicros"]));
      state.account = { ...state.account, creditMicros: balance.toString() };
      state.entries.push({ id: `e${state.entries.length}`, ...body });
      return HttpResponse.json({ creditMicros: balance.toString() }, { status: 201 });
    }),
  ];
}

export function accountsAdmin(
  handlers: readonly RequestHandler[],
  overrides: ConfigOverrides = {},
): Admin {
  const generated = introspectOpenApi(SPEC, { specUrl: SPEC_URL, baseUrl: ACCOUNTS_URL });
  const config = resolveConfig(generated, {
    ...overrides,
    resources: {
      ...overrides.resources,
      accounts: { titleField: "company", ...overrides.resources?.["accounts"] },
    },
  });
  return createAdmin(config, {
    adapter: createRestAdapter(config, { fetch: lumenFetch(handlers) }),
  });
}
