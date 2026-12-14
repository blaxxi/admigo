import { getIntrospectionQuery } from "graphql";
import { introspectGraphql } from "./introspect.js";
import { transport } from "./transport.js";
import type { GraphqlIntrospectOptions, GraphqlIntrospection, TransportOptions } from "./types.js";

export async function introspectGraphqlEndpoint(
  options: GraphqlIntrospectOptions & TransportOptions & { readonly signal?: AbortSignal },
): Promise<GraphqlIntrospection> {
  const send = transport(options.endpoint, options);
  const data = await send(
    { query: getIntrospectionQuery(), variables: {} },
    { signal: options.signal },
  );
  return introspectGraphql(data, options);
}
