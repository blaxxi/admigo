import { describe, expect, it } from "vitest";
import {
  boundsOf,
  clearOf,
  labelBox,
  clusterRadius,
  clusters,
  curvedRoute,
  inside,
  CLUSTER_KEEPOUT,
  keepout,
  labeled,
  PIN_KEEPOUT,
  placeOf,
} from "../../src/widgets/resource-views/model/places";
import type { Pin } from "../../src/widgets/resource-views/model/places";

const FIELDS = { latitude: { name: "lat" }, longitude: { name: "lng" } };
const WORLD = [-180, -85, 180, 85] as const;
const BERLIN = { id: "1", latitude: 52.52, longitude: 13.4 };
const POTSDAM = { id: "2", latitude: 52.39, longitude: 13.06 };
const LISBON = { id: "3", latitude: 38.72, longitude: -9.14 };
const FAR = 3;
const CLOSE = 14;
const REACH = 1.5;

describe("places model", () => {
  it("should_read_coordinates_and_skip_rows_without_a_valid_place", () => {
    expect(placeOf({ lat: "52.52", lng: 13.4 }, FIELDS, "1")).toEqual(BERLIN);
    expect(placeOf({ lat: null, lng: 13.4 }, FIELDS, "2")).toBeUndefined();
    expect(placeOf({ lat: 95, lng: 13.4 }, FIELDS, "3")).toBeUndefined();
  });

  it("should_frame_all_places_and_tell_which_are_inside", () => {
    const bounds = boundsOf([BERLIN, LISBON]);

    expect(bounds).toEqual([-9.14, 38.72, 13.4, 52.52]);
    expect(inside(POTSDAM, [13, 52, 14, 53])).toBe(true);
    expect(inside(LISBON, [13, 52, 14, 53])).toBe(false);
  });

  it("should_cluster_nearby_places_when_zoomed_out_and_split_them_when_zoomed_in", () => {
    const index = clusters([BERLIN, POTSDAM, LISBON]);

    const far = index.pins(WORLD, FAR);
    const close = index.pins(WORLD, CLOSE);

    expect(far.map((pin) => (pin.kind === "cluster" ? pin.count : pin.place.id))).toEqual(
      expect.arrayContaining([2, "3"]),
    );
    expect(close.every((pin) => pin.kind === "place")).toBe(true);
    const cluster = far.find((pin) => pin.kind === "cluster");
    expect(cluster?.kind === "cluster" ? index.expansion(cluster.id, FAR) : 0).toBeGreaterThan(FAR);
  });
});

describe("pin labels", () => {
  const LISBON = { id: "lisbon", x: 100, y: 300, text: "Lisbon Logistics" };
  const PARIS = { id: "paris", x: 400, y: 100, text: "Paris Logistics" };
  const PORTO = { id: "porto", x: 104, y: 290, text: "Porto Logistics" };

  it("should_label_pins_whose_labels_have_room", () => {
    expect([...labeled([LISBON, PARIS])]).toEqual(["lisbon", "paris"]);
  });

  it("should_leave_a_label_out_when_it_would_cover_another", () => {
    expect([...labeled([LISBON, PORTO, PARIS])]).toEqual(["lisbon", "paris"]);
  });

  it("should_label_nothing_when_too_many_pins_are_in_view", () => {
    const crowd = Array.from({ length: 60 }, (_, index) => ({
      id: String(index),
      x: index * 300,
      y: 0,
      text: "Depot",
    }));

    expect(labeled(crowd).size).toBe(0);
  });
});

describe("markers beside map labels", () => {
  const MARKER = 32;
  const city = { left: 90, top: 92, right: 150, bottom: 108 };

  it("should_keep_a_marker_in_place_when_no_label_is_under_it", () => {
    expect(clearOf({ x: 300, y: 300 }, MARKER, [city])).toEqual({ x: 0, y: 0 });
  });

  it("should_move_a_marker_off_a_city_name_to_the_nearest_free_side", () => {
    const offset = clearOf({ x: 120, y: 100 }, MARKER, [city]);
    const box = {
      left: 120 + offset.x - MARKER / 2,
      top: 100 + offset.y - MARKER / 2,
      right: 120 + offset.x + MARKER / 2,
      bottom: 100 + offset.y + MARKER / 2,
    };

    expect(offset).not.toEqual({ x: 0, y: 0 });
    expect(
      box.left < city.right &&
        city.left < box.right &&
        box.top < city.bottom &&
        city.top < box.bottom,
    ).toBe(false);
    expect(Math.hypot(offset.x, offset.y)).toBeLessThanOrEqual(MARKER * REACH);
  });
});

describe("markers inside the map", () => {
  it("should_not_step_a_marker_out_of_the_map_to_clear_a_label", () => {
    const MARKER = 32;
    const area = { left: 0, top: 0, right: 140, bottom: 120 };
    const label = { left: 100, top: 92, right: 160, bottom: 108 };

    const offset = clearOf({ x: 120, y: 100 }, MARKER, [label], area);

    expect(120 + offset.x + MARKER / 2).toBeLessThanOrEqual(area.right);
    expect(100 + offset.y + MARKER / 2).toBeLessThanOrEqual(area.bottom);
  });
});

describe("markers among other markers", () => {
  it("should_move_a_marker_past_a_crowd_rather_than_overlap_another_target", () => {
    const MARKER = 28;
    const area = { left: 0, top: 0, right: 600, bottom: 600 };
    const crowd = Array.from({ length: 7 * 7 }, (_, index) => {
      const left = 160 + (index % 7) * MARKER;
      const top = 160 + Math.floor(index / 7) * MARKER;
      return { left, top, right: left + MARKER, bottom: top + MARKER };
    });

    const offset = clearOf({ x: 258, y: 258 }, MARKER, [], area, crowd);
    const box = {
      left: 258 + offset.x - MARKER / 2,
      top: 258 + offset.y - MARKER / 2,
      right: 258 + offset.x + MARKER / 2,
      bottom: 258 + offset.y + MARKER / 2,
    };

    expect(
      crowd.filter(
        (other) =>
          box.left < other.right &&
          other.left < box.right &&
          box.top < other.bottom &&
          other.top < box.bottom,
      ),
    ).toEqual([]);
  });
});

describe("cluster radius by zoom", () => {
  it("should_draw_tighter_clusters_on_a_continent_than_in_a_city", () => {
    expect(clusterRadius(FAR)).toBeLessThan(clusterRadius(CLOSE));
  });

  it("should_keep_two_depots_a_short_drive_apart_as_two_clusters_at_country_zoom", () => {
    const lyon = Array.from({ length: 3 }, (_, index) => ({
      id: `l${index}`,
      latitude: 45.76 + index * 0.001,
      longitude: 4.84,
    }));
    const geneva = Array.from({ length: 3 }, (_, index) => ({
      id: `g${index}`,
      latitude: 46.2 + index * 0.001,
      longitude: 6.14,
    }));
    const COUNTRY = 6;

    const pins = clusters([...lyon, ...geneva]).pins(WORLD, COUNTRY);

    expect(pins.map((pin) => (pin.kind === "cluster" ? pin.count : 1))).toEqual([3, 3]);
  });
});

describe("label boxes", () => {
  it("should_cover_a_centred_label_by_the_width_of_its_text", () => {
    const box = labelBox({ x: 100, y: 100 }, "France");

    expect(box.left).toBeLessThan(100 - 18);
    expect(box.right).toBeGreaterThan(100 + 18);
    expect(box.right - box.left).toBeLessThan(80);
    expect(box.bottom - box.top).toBeLessThanOrEqual(20);
  });
});

describe("route lines", () => {
  it("should_bend_a_route_through_its_stops_instead_of_a_straight_segment", () => {
    const lisbon = [-9.14, 38.72] as const;
    const porto = [-8.61, 41.15] as const;
    const stops = [lisbon, porto];

    const line = curvedRoute(stops);

    expect(line[0]).toEqual(lisbon);
    expect(line.at(-1)).toEqual(porto);
    expect(line.length).toBeGreaterThan(stops.length);
    const middle = line[Math.floor(line.length / 2)] ?? [0, 0];
    const straight = [(lisbon[0] + porto[0]) / 2, (lisbon[1] + porto[1]) / 2] as const;
    expect(Math.hypot(middle[0] - straight[0], middle[1] - straight[1])).toBeGreaterThan(0.05);
  });

  it("should_pass_through_every_stop_of_a_longer_route", () => {
    const stops: readonly [number, number][] = [
      [0, 0],
      [1, 1],
      [2, 0],
    ];

    const line = curvedRoute(stops);

    for (const stop of stops) expect(line).toContainEqual(stop);
  });
});

describe("keepout", () => {
  it("should_reserve_each_pin_and_its_label_so_base_map_names_give_way", () => {
    const pins: readonly Pin[] = [
      { kind: "place", place: { id: "a", longitude: 11.58, latitude: 48.14 } },
      { kind: "cluster", id: 7, count: 4, longitude: 2.35, latitude: 48.85 },
    ];

    const features = keepout(pins, new Map([["a", "Munich"]]));

    expect(features.map((feature) => feature.properties)).toEqual([
      { size: PIN_KEEPOUT, label: "Munich" },
      { size: CLUSTER_KEEPOUT, label: "" },
    ]);
    expect(features[1]?.geometry.coordinates).toEqual([2.35, 48.85]);
  });
});
