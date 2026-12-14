import type { AdapterCapabilities } from "../adapter/types.js";
import { FILTER_OPS } from "../model/index.js";
import type { RestQueryMapping } from "./mapping-types.js";

export function getManyStrategy(mapping: RestQueryMapping): "filterIn" | "fanout" {
  return mapping.filter.ops.in === undefined ? "fanout" : "filterIn";
}

function filterOps(mapping: RestQueryMapping): AdapterCapabilities["filterOps"] {
  return FILTER_OPS.filter((op) => mapping.filter.ops[op] !== undefined);
}

export function capabilitiesFor(
  mapping: RestQueryMapping,
  bulk: AdapterCapabilities["bulk"],
  validateOnly: boolean,
): AdapterCapabilities {
  return {
    getMany: getManyStrategy(mapping),
    bulk,
    selectAllMatching: bulk === "native",
    search: mapping.search !== undefined,
    cursor: mapping.page.kind === "cursor",
    total: mapping.response.totalPath !== undefined || mapping.response.totalHeader !== undefined,
    validateOnly,
    filterOps: filterOps(mapping),
  };
}
