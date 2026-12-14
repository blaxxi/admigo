import type { AdapterCapabilities, DataAdapter } from "../adapter/types.js";
import { FILTER_OPS } from "../model/index.js";
import { aggregateMode } from "./aggregate.js";
import type { ResourceDef } from "../model/index.js";
import { isWhole } from "./whole-list.js";

function hasWrites(adapter: DataAdapter): boolean {
  return (
    adapter.create !== undefined && adapter.update !== undefined && adapter.delete !== undefined
  );
}

function hasBulk(adapter: DataAdapter): boolean {
  return adapter.updateMany !== undefined && adapter.deleteMany !== undefined;
}

export function resolveCapabilities(
  adapter: DataAdapter,
  def: ResourceDef,
): Required<AdapterCapabilities> {
  const reported = adapter.capabilities(def);
  const bulk = hasBulk(adapter) ? reported.bulk : "none";
  const whole = isWhole(def);
  const aggregate = aggregateMode(adapter, reported);
  return {
    ...reported,
    getMany: adapter.getMany === undefined ? "fanout" : reported.getMany,
    bulk,
    selectAllMatching: bulk !== "none" && reported.selectAllMatching,
    search: (reported.search || whole) && def.search !== false,
    total: reported.total || whole,
    writes: hasWrites(adapter) && reported.writes !== false,
    validateOnly: adapter.validate !== undefined && reported.validateOnly === true,
    filterOps: whole ? FILTER_OPS : (reported.filterOps ?? FILTER_OPS),
    aggregate,
    hourBuckets: whole || (aggregate === "native" && reported.hourBuckets === true),
  };
}
