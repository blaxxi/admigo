import { AdminError } from "@admigo/core";
import { GraphQLError } from "graphql";
import { InstallerError } from "../errors.js";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parse, YAMLParseError } from "yaml";
import type { RestAdapterOptions } from "@admigo/core/openapi";
import { introspectOpenApi } from "@admigo/core/openapi";
import type { SourceAdapterOptions } from "./adapters.js";
import type { GeneratedConfig, ResourceDef } from "@admigo/core";
import type { Installation, SourceKind } from "../interview/state.js";
import { checkedUrl, getText, isLocalUrl } from "./network.js";
import { loadRecipe, readCode } from "./recipes/load.js";
import type { Recipe } from "./recipes/types.js";
import { inferMapping } from "./mapping.js";
import { sourceAdapter } from "./adapters.js";

export type Metadata = Omit<GeneratedConfig, "resources"> & {
  resources: readonly (ResourceDef & { source: SourceKind })[];
};
export interface SourceResult {
  generated: Metadata;
  document?: unknown;
  mapping?: RestAdapterOptions["mapping"];
  adapterOptions?: SourceAdapterOptions;
  declaredServers?: string[];
  collection?: "array" | "data";
  warnings: string[];
}
export interface ReadPermission {
  origin?: string;
  nonProductionOrigin?: string;
  allowRead?: boolean;
  allowProduction?: boolean;
  environment?: Installation["environment"];
}

function localRefs(value: unknown): void {
  if (!value || typeof value !== "object") return;
  for (const server of schemaServers(value))
    checkedUrl(new URL(server.replace(/\{[^}]+\}/g, "0"), "http://localhost").href);
  for (const [key, child] of Object.entries(value)) {
    if (key === "$ref" && typeof child === "string" && !child.startsWith("#"))
      throw new InstallerError(
        "external_reference",
        "External schema references require a bundled OpenAPI file; no implicit network requests are allowed",
      );
    localRefs(child);
  }
}

function preferredBaseUrl(declared: string | undefined, fallback: string): string {
  if (!declared || declared.includes("{")) return fallback;
  try {
    return isLocalUrl(checkedUrl(declared)) ? declared : fallback;
  } catch {
    return fallback;
  }
}

function schemaServers(document: unknown): string[] {
  if (!document || typeof document !== "object") return [];
  if ("servers" in document && Array.isArray(document.servers))
    return document.servers.flatMap((server: unknown) =>
      server && typeof server === "object" && "url" in server && typeof server.url === "string"
        ? [server.url]
        : [],
    );
  if (
    "swagger" in document &&
    document.swagger === "2.0" &&
    "host" in document &&
    typeof document.host === "string"
  ) {
    const schemes =
      "schemes" in document && Array.isArray(document.schemes) ? document.schemes : ["http"];
    const path =
      "basePath" in document && typeof document.basePath === "string" ? document.basePath : "/";
    return schemes
      .filter((scheme): scheme is string => typeof scheme === "string")
      .map((scheme) => `${scheme}://${document.host}${path}`);
  }
  return [];
}

async function loadSourceInput(
  source: Installation["source"],
  options: {
    root: string;
    permission?: ReadPermission;
    mapping?: RestAdapterOptions["mapping"];
    recipe?: Recipe;
    preferSchemaUrl?: boolean;
  },
): Promise<SourceResult> {
  if (source.kind === "code")
    return readCode(
      source.input ? resolve(options.root, source.input) : options.root,
      source.baseUrl,
      options.recipe ?? source.recipe,
      options.root,
    );
  if (source.kind === "manual")
    return {
      generated: {
        version: 1,
        dataSource: { kind: "rest", baseUrl: source.baseUrl },
        resources: [],
        operations: [],
      },
      warnings: ["Add manual resources in admin.config.ts before using the admin."],
    };
  if (!source.input)
    throw new InstallerError(
      "input_required",
      "This source requires --input with a local schema file.",
    );
  const remote = /^https?:\/\//.test(source.input);
  let requestUrl = source.input;
  if (source.kind === "graphql" && remote) {
    const { getIntrospectionQuery } = await import("graphql");
    const endpoint = new URL(source.input);
    endpoint.searchParams.set("query", getIntrospectionQuery());
    requestUrl = endpoint.href;
  }
  const text = remote
    ? (await getText(requestUrl, options.permission ?? {})).text
    : await readFile(resolve(options.root, source.input), "utf8").catch(
        (error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT")
            throw new InstallerError(
              "input_not_found",
              "Source file not found. Check the input path relative to the project.",
            );
          throw error;
        },
      );
  if (source.kind === "probe") {
    const value: unknown = parseSource(() => JSON.parse(text));
    if (!value || typeof value !== "object" || !("generated" in value) || !("collection" in value))
      throw new InstallerError(
        "invalid_source",
        "Use the metadata JSON written by admigo probe --output",
      );
    const generated = value.generated as Metadata;
    if (generated?.version !== 1 || !Array.isArray(generated.resources))
      throw new InstallerError("invalid_source", "Invalid probe metadata");
    return {
      generated: {
        ...generated,
        dataSource: {
          kind: "rest",
          baseUrl: options.preferSchemaUrl
            ? preferredBaseUrl(generated.dataSource.baseUrl, source.baseUrl)
            : source.baseUrl,
        },
        resources: generated.resources.map((resource) => ({ ...resource, source: "probe" })),
      },
      collection: value.collection === "array" ? "array" : "data",
      declaredServers: [generated.dataSource.baseUrl],
      warnings: ["Probe metadata is inferred from one response; review all fields and operations."],
    };
  }

  const document: unknown =
    source.kind === "graphql" ? graphqlDocument(text) : parseSource(() => parse(text));
  if (source.kind === "openapi" || source.kind === "postgrest") localRefs(document);
  if (source.kind === "postgrest" && !listsTables(document))
    throw new InstallerError(
      "schema_hidden",
      "The schema lists no tables. The API may hide them from requests without credentials: export the schema with an access token and pass the saved file with --input.",
    );
  const declaredServers = schemaServers(document);
  const baseUrl = options.preferSchemaUrl
    ? preferredBaseUrl(declaredServers[0], source.baseUrl)
    : source.baseUrl;
  if (source.kind === "openapi") {
    const mapping =
      options.mapping ?? options.recipe?.inferMapping?.(document) ?? inferMapping(document);
    const warnings: string[] = [];
    const config = introspectOpenApi(document, {
      specUrl: remote ? source.input : "./openapi.json",
      baseUrl,
      mapping,
      onWarning: (message) => warnings.push(message),
    });
    return {
      generated: {
        ...config,
        resources: config.resources.map((resource) => ({ ...resource, source: "openapi" })),
      },
      document,
      mapping,
      declaredServers,
      warnings,
    };
  }
  const bridge = sourceAdapter(source.kind);
  const recipe =
    options.recipe ??
    (source.recipe === undefined ? undefined : await loadRecipe(options.root, source.recipe));
  const resources = recipe?.resourceHints?.(document);
  const result = await bridge.introspect(document, {
    baseUrl,
    specUrl: remote ? source.input : "./openapi.json",
    ...(resources && { resources }),
  });
  return {
    generated: {
      ...result.config,
      resources: result.config.resources.map((resource) => ({ ...resource, source: source.kind })),
    },
    adapterOptions: result.adapterOptions,
    document,
    declaredServers,
    warnings: result.warnings,
  };
}

export function schemaSnapshot(
  kind: SourceKind,
  document: unknown,
): { readonly file: string; readonly text: string } {
  if (kind === "graphql" && typeof document === "string")
    return { file: "schema.graphql", text: document.endsWith("\n") ? document : `${document}\n` };
  return {
    file: kind === "graphql" ? "schema.json" : "openapi.json",
    text: `${JSON.stringify(document, null, 2)}\n`,
  };
}

function listsTables(document: unknown): boolean {
  return Boolean(document && typeof document === "object" && "definitions" in document);
}

function graphqlDocument(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function parseSource(read: () => unknown): unknown {
  try {
    return read();
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof YAMLParseError)
      throw new InstallerError(
        "invalid_source",
        "The source is not valid JSON or YAML. Export a valid schema or probe snapshot.",
      );
    throw error;
  }
}

export async function loadSource(
  ...args: Parameters<typeof loadSourceInput>
): Promise<SourceResult> {
  try {
    return await loadSourceInput(...args);
  } catch (error) {
    if (error instanceof AdminError || error instanceof GraphQLError)
      throw new InstallerError(
        "invalid_source",
        "Source schema is invalid or unsupported. Export a valid schema for the selected source kind.",
      );
    throw error;
  }
}
