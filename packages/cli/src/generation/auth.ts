import { presets } from "@admigo/core/openapi";
import type { OperationDef } from "@admigo/core";
import type { Recipe } from "../sources/recipes/types.js";
import type { Metadata } from "../sources/load.js";
import type { RestAdapterOptions } from "@admigo/core/openapi";
import type { Installation } from "../interview/state.js";

type Mapping = RestAdapterOptions["mapping"];
type RecipeAuth = Recipe["auth"];

const PASSWORD = /pass(?:word)?$/i;
const IDENTIFIER = /^(?:email|login|username|user|name|identifier)$/i;
const CSRF_TOKEN = { cookie: "XSRF-TOKEN", header: "X-XSRF-TOKEN" };
const PRESETS = new Map(Object.entries(presets));

function envelopeOf(mapping: Mapping): string | undefined {
  const resolved = typeof mapping === "string" ? PRESETS.get(mapping) : mapping;
  return resolved?.response.itemEnvelope?.key;
}

function meSource(url: string, mapping: Mapping): string {
  const path = envelopeOf(mapping);
  return path === undefined
    ? JSON.stringify(url)
    : `{ url: ${JSON.stringify(url)}, path: ${JSON.stringify(path)} }`;
}

function loginOperation(operations: readonly OperationDef[]): OperationDef | undefined {
  return operations.find(
    (op) =>
      op.method === "post" &&
      !op.path.includes("{") &&
      (op.body?.fields ?? []).some((field) => PASSWORD.test(field.name)),
  );
}

function sessionConfig(
  operations: readonly OperationDef[],
  login: OperationDef,
  mapping: Mapping,
  auth: RecipeAuth,
): string {
  const identifier = (login.body?.fields ?? []).find((field) => IDENTIFIER.test(field.name))?.name;
  const password = (login.body?.fields ?? []).find((field) => PASSWORD.test(field.name))?.name;
  const deletes = operations.find((op) => op.method === "delete" && op.path === login.path);
  const posted = operations.find((op) => op.method === "post" && LOGOUT.test(op.path));
  const me =
    operations.find((op) => op.method === "get" && op.path === login.path) ??
    operations.find((op) => op.method === "get" && ME.test(op.path) && !op.path.includes("{"));
  const csrf = operations.find((op) => op.method === "get" && CSRF.test(op.path));
  const fields = [
    identifier !== undefined &&
      identifier !== "email" &&
      `identifier: ${JSON.stringify(identifier)}`,
    password !== undefined && password !== "password" && `password: ${JSON.stringify(password)}`,
  ].filter((part): part is string => typeof part === "string");
  const parts = [
    'kind: "session"',
    "baseUrl",
    "fetch: devFetch",
    `login: ${JSON.stringify(login.path)}`,
    ...(deletes !== undefined
      ? [`logout: ${JSON.stringify(deletes.path)}`, 'logoutMethod: "DELETE"']
      : posted !== undefined
        ? [`logout: ${JSON.stringify(posted.path)}`]
        : []),
    ...(me === undefined ? [] : [`me: ${meSource(me.path, mapping)}`]),
    ...(identifier !== undefined && /mail/i.test(identifier) ? [] : ['identifier: "username"']),
    ...(fields.length === 0 ? [] : [`fields: { ${fields.join(", ")} }`]),
    ...(csrf === undefined
      ? []
      : [
          `csrf: { url: ${JSON.stringify(csrf.path)}, ${Object.entries(auth?.csrf ?? CSRF_TOKEN)
            .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
            .join(", ")} }`,
        ]),
  ];
  return `{ ${parts.join(", ")} }`;
}

type Operations = Metadata["operations"];

function endpoint(
  operations: Operations,
  methods: readonly string[],
  pattern: RegExp,
): string | undefined {
  return operations
    .filter((operation) => methods.includes(operation.method) && !operation.path.includes("{"))
    .map((operation) => operation.path)
    .sort((a, b) => a.length - b.length)
    .find((path) => pattern.test(path));
}

const ME = /\/(?:me|whoami|user|current[-_]?user|profile|account|session)$/i;
const LOGIN = /\/(?:login|sign[-_]?in|session|sessions|token)$/i;
const LOGOUT = /\/(?:logout|sign[-_]?out)$/i;
const STATUS = /\/(?:status|ping|auth[-_/]?check|check[-_]?auth)$/i;
const CSRF = /csrf/i;

function deletesOnly(operations: Operations, path: string | undefined): boolean {
  const on = operations.filter((op) => op.path === path);
  return on.some((op) => op.method === "delete") && !on.some((op) => op.method === "post");
}

const SOCIAL = /\/(?:social|oauth|sso|connect)\/\{[^}]+\}(?:\/redirect)?$|\/\{[^}]+\}\/redirect$/i;
const DEFAULT_PROVIDERS = ["google"];

function socialStart(
  operations: Operations,
): { path: string; providers: readonly string[] } | undefined {
  const start = operations.find(
    (op) => op.method === "get" && SOCIAL.test(op.path) && op.resource === undefined,
  );
  if (start === undefined) return undefined;
  const provider = start.params.find((param) => param.in === "path");
  const values = provider?.field.enumValues?.filter((v): v is string => typeof v === "string");
  return { path: start.path, providers: values?.length ? values : DEFAULT_PROVIDERS };
}

type SchemeAuth = Exclude<Installation["auth"], "custom">;

function schemeAuth(document: unknown): SchemeAuth | undefined {
  const schemes =
    typeof document === "object" && document !== null && "components" in document
      ? Reflect.get(Reflect.get(document, "components") ?? {}, "securitySchemes")
      : undefined;
  if (typeof schemes !== "object" || schemes === null) return undefined;
  for (const [, scheme] of Object.entries(schemes) as [string, unknown][]) {
    if (typeof scheme !== "object" || scheme === null) continue;
    const type: unknown = Reflect.get(scheme, "type");
    const kind: unknown = Reflect.get(scheme, "scheme");
    const place: unknown = Reflect.get(scheme, "in");
    if (type === "http" && kind === "basic") return "basic";
    if (type === "http") return "bearer";
    if (type === "apiKey") return place === "cookie" ? "cookie" : "api-key";
    if (type === "openIdConnect") return "oidc";
    if (type === "oauth2") return "bearer";
  }
  return undefined;
}

function gatewayUser(operations: Operations): string | undefined {
  if (loginOperation(operations) || endpoint(operations, ["post"], LOGIN)) return undefined;
  return endpoint(operations, ["get"], ME);
}

export function proposedAuth(
  document: unknown,
  generated: Pick<Metadata, "operations">,
  auth?: RecipeAuth,
): { auth: Installation["auth"]; note?: string } {
  const declared = schemeAuth(document);
  if (declared !== undefined) return { auth: declared };
  const social = socialStart(generated.operations);
  if (social !== undefined)
    return {
      auth: "bearer",
      note: `The backend signs in through ${social.path} and hands back a token: sign-in uses those provider buttons (${social.providers.join(", ")}), and the backend must redirect to the admin's /sign-in/callback?token=<token>. Adjust redirect.providers in src/app/auth.ts to the providers it accepts.`,
    };
  const me = auth?.disableGateway ? undefined : gatewayUser(generated.operations);
  if (me !== undefined)
    return {
      auth: "gateway",
      note: `The schema declares no security scheme and no sign-in operation, but GET ${me} reads the signed-in user, so sign-in is taken to happen at a gateway in front of the host (an identity-aware proxy): the admin shows no sign-in page, reads the user from ${me} and turns any 401 into a notice to reload. Set label, ended and signOutUrl in src/app/auth.ts. Answer the sign-in question (or pass answers.auth) when the backend signs in some other way.`,
    };
  return {
    auth: "cookie",
    note: "The schema declares no security scheme, so sign-in assumes a cookie session. Answer the sign-in question (or pass answers.auth) when the API wants a bearer token.",
  };
}

function conventionConfig(
  state: Installation,
  generated: Pick<Metadata, "resources" | "operations">,
  mapping: Mapping,
  auth: RecipeAuth,
): string {
  const operations = generated.operations;
  const me = endpoint(operations, ["get"], ME);
  const login = endpoint(operations, ["post"], LOGIN);
  const logout = endpoint(operations, ["post", "delete"], LOGOUT);
  const csrf = endpoint(operations, ["get"], CSRF);
  const rest = ["openapi", "code", "probe"].includes(state.source.kind);
  const check = rest
    ? (endpoint(
        operations.filter((operation) => operation.resource === undefined),
        ["get"],
        STATUS,
      ) ??
      generated.resources.find(
        (resource) => resource.operations.list && !resource.path.includes("{"),
      )?.path)
    : undefined;
  const signedIn = me
    ? JSON.stringify(me)
    : check
      ? `{ url: ${JSON.stringify(check)}, map: () => ({ name: "Signed in" }) }`
      : '"/me"';
  const entries = (values: Record<string, string | undefined>) =>
    Object.entries(values)
      .filter((entry): entry is [string, string] => entry[1] !== undefined)
      .map(([key, value]) => `${key}: ${value}`)
      .join(", ");
  switch (state.auth) {
    case "cookie":
      if (auth?.sessionPreset && !login)
        return `{ ${entries({
          kind: '"session"',
          baseUrl: "baseUrl",
          fetch: "devFetch",
          preset: JSON.stringify(auth.sessionPreset),
          me: me && meSource(me, mapping),
        })} }`;
      return `{ ${entries({
        kind: '"session"',
        baseUrl: "baseUrl",
        fetch: "devFetch",
        login: login && JSON.stringify(login),
        logout: logout && JSON.stringify(logout),
        me: me ? JSON.stringify(me) : '"/me"',
        csrf:
          csrf &&
          JSON.stringify({
            url: csrf,
            cookie: auth?.csrf?.cookie ?? CSRF_TOKEN.cookie,
            header: auth?.csrf?.header ?? CSRF_TOKEN.header,
          }),
      })} }`;
    case "bearer": {
      const social = socialStart(operations);
      const refresh = endpoint(operations, ["post"], /\/refresh$/i);
      const password = loginOperation(operations);
      return `{ ${entries({
        kind: '"token"',
        baseUrl: "baseUrl",
        fetch: "devFetch",
        login:
          social === undefined
            ? JSON.stringify(login ?? "/login")
            : password && JSON.stringify(password.path),
        ...(social !== undefined && {
          redirect: `{ start: ${JSON.stringify(social.path)}, providers: ${JSON.stringify(social.providers)} }`,
        }),
        logout: JSON.stringify(logout ?? "/logout"),
        logoutMethod: deletesOnly(operations, logout) ? '"DELETE"' : undefined,
        refresh:
          social === undefined
            ? JSON.stringify(refresh ?? "/refresh")
            : refresh && JSON.stringify(refresh),
        me: me ? meSource(me, mapping) : '"/me"',
      })} }`;
    }
    case "basic":
      return `{ kind: "basic", baseUrl, fetch: devFetch, me: ${signedIn}, storage: "session" }`;
    case "api-key":
      return `{ kind: "apiKey", baseUrl, fetch: devFetch, me: ${signedIn}, name: "X-API-Key", in: "header" }`;
    case "gateway":
      return `{ kind: "gateway", baseUrl, fetch: devFetch, me: ${me ? meSource(me, mapping) : '"/me"'} }`;
    case "oidc":
    case "custom":
      return "";
  }
}

export function authConfig(
  state: Installation,
  generated: Pick<Metadata, "resources" | "operations">,
  mapping?: Mapping,
  auth?: RecipeAuth,
): string {
  const login = state.auth === "cookie" ? loginOperation(generated.operations) : undefined;
  return login === undefined
    ? conventionConfig(state, generated, mapping, auth)
    : sessionConfig(generated.operations, login, mapping, auth);
}
