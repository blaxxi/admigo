import Supercluster from "supercluster";
import type { Row } from "./use-view";

export interface Place {
  readonly id: string;
  readonly longitude: number;
  readonly latitude: number;
}

export type Bounds = readonly [west: number, south: number, east: number, north: number];

export type Pin =
  | { readonly kind: "place"; readonly place: Place }
  | {
      readonly kind: "cluster";
      readonly id: number;
      readonly count: number;
      readonly longitude: number;
      readonly latitude: number;
    };

const MAX_ZOOM = 16;
const RADIUS_STEPS: readonly (readonly [zoom: number, radius: number])[] = [
  [5, 28],
  [8, 40],
  [MAX_ZOOM, 56],
];
const LATITUDE = 90;
const LONGITUDE = 180;

function coordinate(value: unknown, limit: number): number | undefined {
  const number = typeof value === "string" && value !== "" ? Number(value) : value;
  return typeof number === "number" && Number.isFinite(number) && Math.abs(number) <= limit
    ? number
    : undefined;
}

export interface PlaceFields {
  readonly latitude: { readonly name: string };
  readonly longitude: { readonly name: string };
}

export function placeOf(row: Row, fields: PlaceFields, id: string): Place | undefined {
  const latitude = coordinate(row[fields.latitude.name], LATITUDE);
  const longitude = coordinate(row[fields.longitude.name], LONGITUDE);
  return latitude === undefined || longitude === undefined
    ? undefined
    : { id, latitude, longitude };
}

export function boundsOf(places: readonly Place[]): Bounds | undefined {
  if (places.length === 0) return undefined;
  const longitudes = places.map((place) => place.longitude);
  const latitudes = places.map((place) => place.latitude);
  return [
    Math.min(...longitudes),
    Math.min(...latitudes),
    Math.max(...longitudes),
    Math.max(...latitudes),
  ];
}

export function inside(place: Place, bounds: Bounds): boolean {
  const [west, south, east, north] = bounds;
  return (
    place.longitude >= west &&
    place.longitude <= east &&
    place.latitude >= south &&
    place.latitude <= north
  );
}

export interface Clusters {
  readonly pins: (bounds: Bounds, zoom: number) => readonly Pin[];
  readonly expansion: (id: number, zoom: number) => number;
}

export function clusterRadius(zoom: number): number {
  return (RADIUS_STEPS.find(([until]) => zoom <= until) ?? RADIUS_STEPS.at(-1) ?? [0, 0])[1];
}

function indexOf(places: readonly Place[], radius: number): Supercluster<{ readonly id: string }> {
  const index = new Supercluster<{ readonly id: string }>({ radius, maxZoom: MAX_ZOOM });
  index.load(
    places.map((place) => ({
      type: "Feature",
      properties: { id: place.id },
      geometry: { type: "Point", coordinates: [place.longitude, place.latitude] },
    })),
  );
  return index;
}

export function clusters(places: readonly Place[]): Clusters {
  const indexes = new Map<number, Supercluster<{ readonly id: string }>>();
  const at = (zoom: number) => {
    const radius = clusterRadius(zoom);
    const known = indexes.get(radius);
    if (known !== undefined) return known;
    const made = indexOf(places, radius);
    indexes.set(radius, made);
    return made;
  };
  const byId = new Map(places.map((place) => [place.id, place]));
  return {
    pins: (bounds, zoom) =>
      at(zoom)
        .getClusters([...bounds], Math.round(zoom))
        .flatMap((feature): Pin[] => {
          const [longitude = 0, latitude = 0] = feature.geometry.coordinates;
          const properties: unknown = feature.properties;
          const cluster =
            typeof properties === "object" && properties !== null
              ? Reflect.get(properties, "cluster_id")
              : undefined;
          if (typeof cluster === "number") {
            const count: unknown = Reflect.get(properties ?? {}, "point_count");
            return [
              {
                kind: "cluster",
                id: cluster,
                count: typeof count === "number" ? count : 0,
                longitude,
                latitude,
              },
            ];
          }
          const id: unknown =
            typeof properties === "object" && properties !== null
              ? Reflect.get(properties, "id")
              : undefined;
          const place = typeof id === "string" ? byId.get(id) : undefined;
          return place === undefined ? [] : [{ kind: "place", place }];
        }),
    expansion: (id, zoom) => at(zoom).getClusterExpansionZoom(id),
  };
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

const SIDES: readonly Point[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
  { x: 0, y: 1 },
  { x: Math.SQRT1_2, y: -Math.SQRT1_2 },
  { x: -Math.SQRT1_2, y: -Math.SQRT1_2 },
  { x: Math.SQRT1_2, y: Math.SQRT1_2 },
  { x: -Math.SQRT1_2, y: Math.SQRT1_2 },
];
const STEPS = 8;
const REACH = 2;

const BASE_CHAR_PX = 7.5;
const BASE_LABEL_PAD = 4;
const BASE_LABEL_HALF_HEIGHT = 9;

export function labelBox(anchor: Point, text: string): Rect {
  const half = (text.length * BASE_CHAR_PX) / 2 + BASE_LABEL_PAD;
  return {
    left: anchor.x - half,
    top: anchor.y - BASE_LABEL_HALF_HEIGHT,
    right: anchor.x + half,
    bottom: anchor.y + BASE_LABEL_HALF_HEIGHT,
  };
}

export function clearOf(
  point: Point,
  size: number,
  labels: readonly Rect[],
  area?: Rect,
  markers: readonly Rect[] = [],
): Point {
  const half = size / 2;
  const boxAt = (offset: Point): Rect => ({
    left: point.x + offset.x - half,
    top: point.y + offset.y - half,
    right: point.x + offset.x + half,
    bottom: point.y + offset.y + half,
  });
  const within = (box: Rect) =>
    area === undefined ||
    (box.left >= area.left &&
      box.top >= area.top &&
      box.right <= area.right &&
      box.bottom <= area.bottom);
  const apart = (box: Rect) => !markers.some((marker) => collides(box, marker));
  const clear = (box: Rect) => !labels.some((label) => collides(box, label));
  const origin = { x: 0, y: 0 };
  const candidates = [
    origin,
    ...Array.from({ length: STEPS }, (_, index) => (size * REACH * (index + 1)) / STEPS).flatMap(
      (reach) =>
        SIDES.map((side) => ({ x: Math.round(side.x * reach), y: Math.round(side.y * reach) })),
    ),
  ];
  const fits = (offset: Point) => within(boxAt(offset)) && apart(boxAt(offset));
  const span = area === undefined ? 0 : Math.max(area.right - area.left, area.bottom - area.top);
  const farther = (): Point | undefined => {
    for (let reach = size * REACH + size / 2; reach <= span; reach += size / 2) {
      const found = SIDES.map((side) => ({
        x: Math.round(side.x * reach),
        y: Math.round(side.y * reach),
      })).find(fits);
      if (found !== undefined) return found;
    }
    return undefined;
  };
  return (
    candidates.find((offset) => fits(offset) && clear(boxAt(offset))) ??
    candidates.find(fits) ??
    farther() ??
    candidates.find((offset) => within(boxAt(offset))) ??
    origin
  );
}

export interface PinLabel {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly text: string;
}

export interface Rect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

const LABEL_LIMIT = 40;
const PIN_RADIUS = 8;
const LABEL_GAP = 4;
const LABEL_HEIGHT = 18;
const CHAR_WIDTH = 7;
const LABEL_PADDING = 8;

function rectOf(label: PinLabel): Rect {
  const left = label.x + PIN_RADIUS + LABEL_GAP;
  return {
    left,
    top: label.y - LABEL_HEIGHT / 2,
    right: left + label.text.length * CHAR_WIDTH + LABEL_PADDING,
    bottom: label.y + LABEL_HEIGHT / 2,
  };
}

function pinRect(label: PinLabel): Rect {
  return {
    left: label.x - PIN_RADIUS,
    top: label.y - PIN_RADIUS,
    right: label.x + PIN_RADIUS,
    bottom: label.y + PIN_RADIUS,
  };
}

function collides(first: Rect, second: Rect): boolean {
  return (
    first.left < second.right &&
    second.left < first.right &&
    first.top < second.bottom &&
    second.top < first.bottom
  );
}

export function labeled(labels: readonly PinLabel[]): ReadonlySet<string> {
  if (labels.length > LABEL_LIMIT) return new Set();
  const pins = labels.map(pinRect);
  const placed: Rect[] = [];
  const shown = new Set<string>();
  labels.forEach((label, index) => {
    const rect = rectOf(label);
    const blocked =
      placed.some((other) => collides(rect, other)) ||
      pins.some((pin, other) => other !== index && collides(rect, pin));
    if (blocked) return;
    placed.push(rect);
    shown.add(label.id);
  });
  return shown;
}

export type Coordinate = readonly [longitude: number, latitude: number];

const BEND = 0.12;
const SEGMENT_POINTS = 16;

export function curvedRoute(stops: readonly Coordinate[]): Coordinate[] {
  const first = stops[0];
  if (first === undefined) return [];
  const line: Coordinate[] = [first];
  stops.slice(1).forEach((to, index) => {
    const from = stops[index] ?? first;
    const sign = index % 2 === 0 ? 1 : -1;
    const control: Coordinate = [
      (from[0] + to[0]) / 2 - (to[1] - from[1]) * BEND * sign,
      (from[1] + to[1]) / 2 + (to[0] - from[0]) * BEND * sign,
    ];
    for (let step = 1; step < SEGMENT_POINTS; step += 1) {
      const t = step / SEGMENT_POINTS;
      const u = 1 - t;
      line.push([
        u * u * from[0] + 2 * u * t * control[0] + t * t * to[0],
        u * u * from[1] + 2 * u * t * control[1] + t * t * to[1],
      ]);
    }
    line.push(to);
  });
  return line;
}

export const PIN_KEEPOUT = 28;
export const CLUSTER_KEEPOUT = 36;

export interface KeepoutFeature {
  readonly type: "Feature";
  readonly properties: { readonly size: number; readonly label: string };
  readonly geometry: { readonly type: "Point"; readonly coordinates: readonly [number, number] };
}

export function keepout(
  pins: readonly Pin[],
  names: ReadonlyMap<string, string>,
): readonly KeepoutFeature[] {
  return pins.map((pin) => {
    const place = pin.kind === "place" ? pin.place : pin;
    return {
      type: "Feature",
      properties: {
        size: pin.kind === "place" ? PIN_KEEPOUT : CLUSTER_KEEPOUT,
        label: pin.kind === "place" ? (names.get(pin.place.id) ?? "") : "",
      },
      geometry: { type: "Point", coordinates: [place.longitude, place.latitude] },
    };
  });
}
