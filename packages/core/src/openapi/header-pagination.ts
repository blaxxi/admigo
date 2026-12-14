import { parseLinkHeader } from "@web3-storage/parse-link-header";
import type { ListResult, Page } from "../model/index.js";
import type { RestQueryMapping } from "./mapping-types.js";

const MAX_LINK_HEADER_LENGTH = 64 * 1024;

function positiveInteger(value: string | null): number | undefined {
  if (value === null || value.trim() === "") return undefined;
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : undefined;
}

function pageFromLink(url: string, mapping: RestQueryMapping, current?: Page): Page | undefined {
  const params = new URL(url, "https://pagination.invalid").searchParams;
  const page = mapping.page;
  if (page.kind === "offset") {
    const number = positiveInteger(params.get(page.pageParam));
    const perPage = params.has(page.perPageParam)
      ? positiveInteger(params.get(page.perPageParam))
      : current?.kind === "offset"
        ? current.perPage
        : undefined;
    return number === undefined || perPage === undefined
      ? undefined
      : { kind: "offset", page: number, perPage };
  }
  const first = params.has(page.firstParam)
    ? positiveInteger(params.get(page.firstParam))
    : current?.kind === "cursor"
      ? current.first
      : undefined;
  const after = params.get(page.afterParam);
  return first === undefined
    ? undefined
    : { kind: "cursor", first, ...(after !== null && { after }) };
}

export function headerPagination(
  headers: Headers,
  mapping: RestQueryMapping,
  current?: Page,
): Omit<ListResult, "items"> {
  const { totalHeader, linksHeader } = mapping.response;
  const totalText = totalHeader === undefined ? null : headers.get(totalHeader);
  const total = totalText === null || totalText.trim() === "" ? NaN : Number(totalText);
  const links =
    linksHeader === undefined
      ? null
      : parseLinkHeader(headers.get(linksHeader), {
          maxHeaderLength: MAX_LINK_HEADER_LENGTH,
          throwOnMaxHeaderLengthExceeded: true,
        });
  const pagination: { next?: Page; prev?: Page; last?: Page } = {};
  for (const rel of ["next", "prev", "last"] as const) {
    const link = links?.[rel];
    if (link !== undefined) {
      const page = pageFromLink(link.url, mapping, current);
      if (page !== undefined) pagination[rel] = page;
    }
  }
  return {
    ...(Number.isSafeInteger(total) && total >= 0 && { total }),
    ...(Object.keys(pagination).length > 0 && { pagination }),
    ...(pagination.next?.kind === "cursor" &&
      pagination.next.after !== undefined && { nextCursor: pagination.next.after }),
  };
}
