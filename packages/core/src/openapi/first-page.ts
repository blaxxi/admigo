import type { Page } from "../model/index.js";
import type { RestQueryMapping } from "./mapping-types.js";

export function firstPage(size: number, mapping: RestQueryMapping): Page {
  switch (mapping.page.kind) {
    case "offset":
      return { kind: "offset", page: 1, perPage: size };
    case "cursor":
      return { kind: "cursor", first: size };
  }
}
