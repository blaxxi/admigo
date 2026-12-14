import { describe, expect, it } from "vitest";
import { bandTiles } from "../../src/widgets/insights/model/band";
import { demoDefs } from "../demo-configs";

const TODAY = "2026-11-14";
const NO_STATUSES = { has: () => false };
const ATTENTION: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  "lumen-store/admin": { orders: "pending" },
  "teamflow/admin": { tasks: "urgent" },
  "fleetwatch/admin": { trips: "delayed", incidents: "serious" },
};

async function banded(admin: string): Promise<(name: string) => boolean> {
  const defs = await demoDefs(admin);
  return (name) => {
    const def = defs.find((candidate) => candidate.name === name);
    if (def === undefined) throw new Error(`No resource ${name} in ${admin}.`);
    const view = def.views?.find((candidate) => candidate.id === ATTENTION[admin]?.[name]);
    const context = {
      statuses: NO_STATUSES,
      today: TODAY,
      ...(view === undefined
        ? {}
        : { attention: { label: view.name, filters: view.query.filters } }),
    };
    return bandTiles(def, undefined, context).length > 0;
  };
}

describe("metrics band in the demos", () => {
  it.each([
    ["lumen-store/admin", ["orders", "products"], ["customers", "categories", "tags", "api-keys"]],
    [
      "teamflow/admin",
      ["tasks", "projects"],
      ["comments", "activity_log", "labels", "memberships", "profiles"],
    ],
    ["fleetwatch/admin", ["trips", "vehicles"], ["incidents", "telemetryPoints", "regions"]],
  ])("should_show_the_band_only_where_it_helps_in_%s", async (admin, shown, hidden) => {
    const has = await banded(admin);

    expect(shown.filter((name) => !has(name))).toEqual([]);
    expect(hidden.filter(has)).toEqual([]);
  });
});
