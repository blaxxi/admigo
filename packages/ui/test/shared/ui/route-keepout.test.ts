import { describe, expect, it } from "vitest";
import { routeKeepout } from "../../../src/shared/ui/mapcn/route-keepout";

describe("route keepout", () => {
  it("should_reserve_room_along_the_route_so_base_map_names_give_way", () => {
    const layer = routeKeepout("trips-route");

    expect(layer.type).toBe("symbol");
    expect(layer.source).toBe("trips-route-source");
    expect(layer.layout?.["symbol-placement"]).toBe("line");
    expect(layer.layout?.["icon-allow-overlap"]).toBe(true);
    expect(layer.layout?.["icon-ignore-placement"]).toBe(false);
    expect(layer.layout?.["symbol-spacing"]).toBeLessThanOrEqual(12);
  });
});
