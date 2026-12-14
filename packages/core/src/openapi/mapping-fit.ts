import type { DataAdapter } from "../adapter/types.js";
import type { OperationDef, ResourceDef } from "../model/index.js";
import { filterParamName } from "./mapping.js";
import type { RestQueryMapping, RestValidateOnly } from "./mapping-types.js";

function encodedNames(resource: ResourceDef, mapping: RestQueryMapping): ReadonlySet<string> {
  const page = mapping.page;
  return new Set([
    mapping.sort.param,
    ...(mapping.search === undefined ? [] : [mapping.search.param]),
    ...(resource.listing?.search === undefined ? [] : [resource.listing.search]),
    ...(resource.listing?.sort === undefined ? [] : [resource.listing.sort.param]),
    ...(resource.listing?.sort?.directionParam === undefined
      ? []
      : [resource.listing.sort.directionParam]),
    ...(resource.listing?.ignored ?? []),
    ...(resource.listing?.filterList === undefined ? [] : [resource.listing.filterList.param]),
    ...resource.fields.flatMap((field) => Object.values(field.filterParams ?? {})),
    ...(page.kind === "offset"
      ? [page.pageParam, page.perPageParam]
      : [page.afterParam, page.firstParam]),
    ...resource.fields.flatMap((field) =>
      Object.values(mapping.filter.ops).map((token) =>
        filterParamName(field.name, token, mapping.filter),
      ),
    ),
  ]);
}

export function mappingDiagnostics(
  resource: ResourceDef,
  operations: readonly OperationDef[],
  mapping: RestQueryMapping,
  validateOnly: RestValidateOnly | undefined,
): ReturnType<NonNullable<DataAdapter["diagnostics"]>> {
  const operation = operations.find(
    (candidate) =>
      candidate.method === "get" &&
      candidate.path === resource.path &&
      candidate.resource === resource.name,
  );
  const markers = new Set([
    ...Object.keys(validateOnly?.query ?? {}),
    ...(validateOnly?.fields !== undefined && "param" in validateOnly.fields
      ? [validateOnly.fields.param]
      : []),
  ]);
  const params =
    operation?.params.filter((param) => param.in === "query" && !markers.has(param.name)) ?? [];
  const encoded = encodedNames(resource, mapping);
  const unexplained = params.filter(
    (param) =>
      !encoded.has(param.name) ||
      param.field.type === "object" ||
      param.field.type === "json" ||
      param.style === "deepObject",
  );
  if (unexplained.length === 0) return [];
  const names = unexplained.map((param) => JSON.stringify(param.name)).join(", ");
  const path = `RestAdapterOptions.resources.${resource.name}`;
  return [
    {
      path,
      message: `The REST mapping explains ${params.length - unexplained.length} of ${params.length} declared list query parameters. Unexplained parameters: ${names}. Configure ${path}.mapping or ${path}.listParams, or use a custom DataAdapter.`,
    },
  ];
}
