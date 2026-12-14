import type { ResourceListing } from "../model/index.js";
import type { RestQueryMapping } from "./mapping-types.js";

type ListPaging = Pick<ResourceListing, "page" | "nextCursor">;

const PAGE_NAMES = ["page"];
const SIZE_NAMES = ["per_page", "perPage", "pageSize", "page_size", "limit", "size"];
const CURSOR_NAMES = ["cursor", "after"];
const FALLBACK_SIZE = "per_page";

function cursorPaging(
  declared: ReadonlySet<string>,
  mapping: RestQueryMapping,
  nextCursor: string | undefined,
): ListPaging | undefined {
  const own = mapping.page.kind === "cursor" ? mapping.page : undefined;
  const after = [own?.afterParam, ...CURSOR_NAMES].find((name) => name && declared.has(name));
  const path = nextCursor ?? mapping.response.nextCursorPath;
  if (after === undefined || path === undefined) return undefined;
  const first =
    [own?.firstParam, ...SIZE_NAMES].find((name) => name && declared.has(name)) ??
    own?.firstParam ??
    FALLBACK_SIZE;
  return {
    ...((own?.afterParam !== after || own.firstParam !== first) && {
      page: { kind: "cursor", afterParam: after, firstParam: first },
    }),
    ...(path !== mapping.response.nextCursorPath && { nextCursor: path }),
  };
}

function offsetPaging(declared: ReadonlySet<string>, mapping: RestQueryMapping): ListPaging {
  const own = mapping.page.kind === "offset" ? mapping.page : undefined;
  const page = [own?.pageParam, ...PAGE_NAMES].find((name) => name && declared.has(name));
  if (page === undefined) return {};
  const size =
    [own?.perPageParam, ...SIZE_NAMES].find((name) => name && declared.has(name)) ??
    own?.perPageParam ??
    FALLBACK_SIZE;
  return own?.pageParam === page && own.perPageParam === size
    ? {}
    : { page: { kind: "offset", pageParam: page, perPageParam: size } };
}

export function declaresPaging(declared: ReadonlySet<string>, mapping: RestQueryMapping): boolean {
  const own = mapping.page.kind === "offset" ? mapping.page.pageParam : mapping.page.afterParam;
  return [own, ...PAGE_NAMES, ...CURSOR_NAMES].some((name) => declared.has(name));
}

export function listPaging(
  declared: ReadonlySet<string>,
  mapping: RestQueryMapping,
  nextCursor: string | undefined,
): ListPaging {
  return cursorPaging(declared, mapping, nextCursor) ?? offsetPaging(declared, mapping);
}

export function withPaging(mapping: RestQueryMapping, paging: ListPaging): RestQueryMapping {
  return {
    ...mapping,
    ...(paging.page !== undefined && { page: paging.page }),
    ...(paging.nextCursor !== undefined && {
      response: { ...mapping.response, nextCursorPath: paging.nextCursor },
    }),
  };
}
