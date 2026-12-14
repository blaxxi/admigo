import type { FieldDef, ResourceDef } from "@admigo/core";
import { cn } from "cn";
import type * as MapLibreGL from "maplibre-gl";
import { memo, useEffect, useMemo, useState } from "react";
import type { CSSProperties, ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Cell, FieldChip, nameRelations, useRecordFace, useRecordNames } from "@/entities/resource";
import { useLabel } from "@/shared/i18n";
import { Map as MapCanvas, MapKeepout, MapMarker, MapRoute, useMap } from "@/shared/ui/mapcn";
import { Skeleton, Switch } from "@/shared/ui/shadcn";
import { cardFacts } from "../model/facts";
import {
  boundsOf,
  clearOf,
  clusters,
  curvedRoute,
  keepout,
  inside,
  labelBox,
  labeled,
  placeOf,
} from "../model/places";
import type { Bounds, Pin, Place, PlaceFields, Point, Rect } from "../model/places";
import { useQuickEdit } from "../model/use-quick-edit";
import { useViewContext, useViewRows } from "../model/use-view";
import type { ResourceViewProps, ViewContext } from "../model/use-view";
import { MoreRows, ViewFrame } from "./view-frame";

export interface MapViewProps extends ResourceViewProps {
  readonly list?: boolean;
  readonly route?: boolean;
}

const MAP_LIMIT = 500;
const FACTS = 2;
const SKELETON_ROWS = 8;
const WORLD: Bounds = [-180, -85, 180, 85];
const CLUSTER_PX = 32;
const PIN_PX = 28;
const NEAR_PX = 160;
const EDGE_PX = 8;

interface Viewport {
  readonly bounds: Bounds;
  readonly zoom: number;
}

function viewportOf(map: MapLibreGL.Map): Viewport {
  const box = map.getBounds();
  return {
    bounds: [box.getWest(), box.getSouth(), box.getEast(), box.getNorth()],
    zoom: map.getZoom(),
  };
}

function labelRects(map: MapLibreGL.Map, point: Point): readonly Rect[] {
  const layers = (map.getStyle()?.layers ?? [])
    .filter((layer) => layer.type === "symbol")
    .map((layer) => layer.id);
  if (layers.length === 0) return [];
  const box: [MapLibreGL.PointLike, MapLibreGL.PointLike] = [
    [point.x - NEAR_PX, point.y - NEAR_PX],
    [point.x + NEAR_PX, point.y + NEAR_PX],
  ];
  return map.queryRenderedFeatures(box, { layers }).flatMap((feature) => {
    const geometry = feature.geometry;
    if (geometry.type !== "Point") return [];
    const [longitude = 0, latitude = 0] = geometry.coordinates;
    const anchor = map.project([longitude, latitude]);
    const text = String(
      feature.properties["name:latin"] ??
        feature.properties["name"] ??
        feature.properties["name_en"] ??
        "",
    );
    return [labelBox(anchor, text)];
  });
}

function offsetStyle(offset: Point): CSSProperties | undefined {
  return offset.x === 0 && offset.y === 0
    ? undefined
    : { translate: `${offset.x}px ${offset.y}px` };
}

function Leader({ offset }: { readonly offset: Point }): ReactElement | null {
  const length = Math.hypot(offset.x, offset.y);
  if (length === 0) return null;
  return (
    <span
      aria-hidden
      data-slot="map-pin-leader"
      className="pointer-events-none absolute top-1/2 h-0.5 origin-left -translate-y-1/2 rounded-full bg-primary"
      style={{ left: "50%", width: length, rotate: `${Math.atan2(offset.y, offset.x)}rad` }}
    />
  );
}

function useSettled(map: MapLibreGL.Map | null): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (map === null) return undefined;
    const settle = () => setCount((value) => value + 1);
    map.on("idle", settle);
    return () => {
      map.off("idle", settle);
    };
  }, [map]);
  return count;
}

function placesKey(places: readonly Place[]): string {
  return places.map((place) => `${place.id}:${place.latitude}:${place.longitude}`).join("|");
}

function useStablePlaces(places: readonly Place[]): readonly Place[] {
  const [stable, setStable] = useState(places);
  if (placesKey(stable) !== placesKey(places)) setStable(places);
  return stable;
}

function MapSkeleton(): ReactElement {
  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex w-80 flex-col gap-2 border-e border-border p-2 max-md:hidden">
        {Array.from({ length: SKELETON_ROWS }, (_, index) => (
          <Skeleton key={index} className="h-12 w-full" />
        ))}
      </div>
      <Skeleton className="flex-1 rounded-none" />
    </div>
  );
}

function Pins({
  view,
  places,
  viewport,
  hovered,
  activeId,
  titles,
  names,
  fixed,
}: {
  readonly view: ViewContext;
  readonly places: readonly Place[];
  readonly viewport: Viewport;
  readonly hovered: string | undefined;
  readonly activeId: string | undefined;
  readonly titles: ReadonlyMap<string, string>;
  readonly names: ReadonlyMap<string, string>;
  readonly fixed: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { map } = useMap();
  useSettled(map);
  const index = useMemo(() => clusters(places), [places]);
  const pins: readonly Pin[] = fixed
    ? places.map((place) => ({ kind: "place", place }))
    : index.pins(viewport.bounds, viewport.zoom);
  const placed: Rect[] = [];
  const nudge = (longitude: number, latitude: number, size: number): Point => {
    if (map === null) return { x: 0, y: 0 };
    const point = map.project([longitude, latitude]);
    const frame = map.getContainer().getBoundingClientRect();
    const area = {
      left: EDGE_PX,
      top: EDGE_PX,
      right: frame.width - EDGE_PX,
      bottom: frame.height - EDGE_PX,
    };
    const offset = clearOf(point, size, fixed ? [] : labelRects(map, point), area, placed);
    const half = size / 2;
    placed.push({
      left: point.x + offset.x - half,
      top: point.y + offset.y - half,
      right: point.x + offset.x + half,
      bottom: point.y + offset.y + half,
    });
    return offset;
  };
  const offsets = pins.map((pin) =>
    pin.kind === "cluster"
      ? nudge(pin.longitude, pin.latitude, CLUSTER_PX)
      : nudge(pin.place.longitude, pin.place.latitude, PIN_PX),
  );
  const named = labeled(
    map === null
      ? []
      : pins.flatMap((pin, at) => {
          if (pin.kind === "cluster") return [];
          const point = map.project([pin.place.longitude, pin.place.latitude]);
          const offset = offsets[at] ?? { x: 0, y: 0 };
          const text = names.get(pin.place.id);
          return text === undefined
            ? []
            : [{ id: pin.place.id, x: point.x + offset.x, y: point.y + offset.y, text }];
        }),
  );
  const reserved = keepout(pins, new Map([...names].filter(([id]) => named.has(id))));
  return (
    <>
      <MapKeepout id={`${view.def.name}-keepout`} features={reserved} />
      {pins.map((pin, at) => {
        const offset = offsets[at] ?? { x: 0, y: 0 };
        if (pin.kind === "cluster")
          return (
            <MapMarker key={`c${pin.id}`} longitude={pin.longitude} latitude={pin.latitude}>
              <button
                type="button"
                data-slot="map-cluster"
                style={offsetStyle(offset)}
                aria-label={t(($) => $.views.map.cluster, { count: pin.count })}
                onClick={() =>
                  map?.easeTo({
                    center: [pin.longitude, pin.latitude],
                    zoom: index.expansion(pin.id, viewport.zoom),
                  })
                }
                className="flex size-8 cursor-pointer items-center justify-center rounded-full border-2 border-background bg-primary text-xs font-medium text-primary-foreground shadow-pop outline-none tabular-nums transition-transform duration-fast hover:scale-110 focus-visible:focus-ring"
              >
                {pin.count}
              </button>
            </MapMarker>
          );
        return (
          <MapMarker
            key={pin.place.id}
            longitude={pin.place.longitude}
            latitude={pin.place.latitude}
          >
            {fixed ? <Leader offset={offset} /> : null}
            <span className="relative flex" style={offsetStyle(offset)}>
              <button
                type="button"
                data-slot="map-pin"
                data-active={hovered === pin.place.id || activeId === pin.place.id ? "" : undefined}
                aria-label={titles.get(pin.place.id) ?? pin.place.id}
                onClick={() => view.open(pin.place.id)}
                className="group/pin flex size-7 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:focus-ring before:block before:size-3.5 before:rounded-full before:border-2 before:border-background before:bg-primary before:shadow-edge before:transition-transform before:duration-fast hover:before:scale-125 data-active:before:scale-150"
              />
              {named.has(pin.place.id) ? (
                <span
                  aria-hidden
                  data-slot="map-pin-label"
                  className="pointer-events-none absolute start-[calc(100%-0.125rem)] top-1/2 -translate-y-1/2 rounded-sm bg-background/90 px-1 text-2xs font-medium whitespace-nowrap text-text-strong shadow-edge"
                >
                  {names.get(pin.place.id)}
                </span>
              ) : null}
            </span>
          </MapMarker>
        );
      })}
    </>
  );
}

const PlaceItem = memo(function PlaceItem({
  view,
  row,
  id,
  title,
  facts,
  active,
  onHover,
}: {
  readonly view: ViewContext;
  readonly row: Readonly<Record<string, unknown>>;
  readonly id: string;
  readonly title: string | undefined;
  readonly facts: readonly FieldDef[];
  readonly active: boolean;
  readonly onHover: (id: string | undefined) => void;
}): ReactElement {
  const label = useLabel();
  const { def, shape } = view;
  return (
    <li
      data-slot="map-item"
      data-active={active ? "" : undefined}
      className="relative flex flex-col gap-1 rounded-md px-2.5 py-2 transition-colors duration-fast hover:bg-fill-subtle data-active:bg-fill"
    >
      <button
        type="button"
        aria-label={title ?? id}
        onMouseEnter={() => onHover(id)}
        onMouseLeave={() => onHover(undefined)}
        onFocus={() => onHover(id)}
        onBlur={() => onHover(undefined)}
        onClick={() => view.open(id)}
        className="absolute inset-0 cursor-pointer rounded-md outline-none transition-colors duration-fast focus-visible:focus-inset"
      />
      <div className="pointer-events-none flex min-w-0 flex-col gap-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-text-strong">
            {title}
          </span>
          {shape.status === undefined ? null : (
            <span className="flex shrink-0 text-xs">
              <Cell def={def} field={shape.status} record={row} />
            </span>
          )}
        </span>
        {facts.length === 0 ? null : (
          <span className="flex min-w-0 flex-wrap gap-x-3 text-xs">
            {ownFacts(def, row, facts).map((field) => (
              <FieldChip
                key={field.name}
                def={def}
                field={field}
                record={row}
                label={label.field(def, field)}
                className="h-5"
              />
            ))}
          </span>
        )}
      </div>
    </li>
  );
});

function MapBody({
  view,
  activeId,
  list = true,
  route = false,
}: {
  readonly view: ViewContext;
  readonly activeId?: string;
  readonly list?: boolean;
  readonly route?: boolean;
}) {
  const { t } = useTranslation();
  const label = useLabel();
  const face = useRecordFace();
  const edit = useQuickEdit(view.resource);
  const { def, shape } = view;
  const rows = useViewRows(view.resource, view.query, MAP_LIMIT);
  const [viewport, setViewport] = useState<Viewport>({ bounds: WORLD, zoom: 1 });
  const [area, setArea] = useState(false);
  const [hovered, setHovered] = useState<string | undefined>(undefined);
  const fields: PlaceFields | undefined =
    shape.latitude === undefined || shape.longitude === undefined
      ? undefined
      : { latitude: shape.latitude, longitude: shape.longitude };
  const shown = rows.rows.map(edit.shown);
  const name = useRecordNames(def, shown);
  const located =
    fields === undefined
      ? []
      : shown.flatMap((row) => {
          const place = placeOf(row, fields, view.idOf(row));
          return place === undefined ? [] : [{ row, place }];
        });
  const places = useStablePlaces(located.map((entry) => entry.place));
  const titles = new Map(shown.map((row) => [view.idOf(row), name(row)]));
  const names = new Map(
    shown.flatMap((row) => {
      const title = face(def, row).title;
      return title === undefined ? [] : [[view.idOf(row), title] as const];
    }),
  );
  const missing = shown.length - located.length;
  const partial = !rows.fetchingMore && rows.total !== undefined && rows.total > shown.length;
  const listed = area ? located.filter((entry) => inside(entry.place, viewport.bounds)) : located;
  const facts: readonly FieldDef[] = useMemo(
    () => cardFacts(def, shape, FACTS, [shape.latitude, shape.longitude]),
    [def, shape],
  );
  const frame = boundsOf(places);
  const path = useMemo(
    () => places.map((place): readonly [number, number] => [place.longitude, place.latitude]),
    [places],
  );
  return (
    <ViewFrame
      view={view}
      rows={rows}
      label={t(($) => $.views.map.label, { resource: label.resource(def) })}
      slot="map-view"
      skeleton={<MapSkeleton />}
    >
      <div className="flex min-h-0 flex-1 max-md:flex-col-reverse">
        <div
          hidden={!list}
          className="flex min-h-0 w-full shrink-0 flex-col md:w-80 md:border-e md:border-border max-md:h-1/2 max-md:border-t max-md:border-border"
        >
          <label className="flex h-(--filter-row-h) shrink-0 cursor-pointer items-center gap-2 border-b border-border px-(--gutter) text-sm text-text-secondary">
            <Switch checked={area} onCheckedChange={(checked) => setArea(checked === true)} />
            {t(($) => $.views.map.filterArea)}
          </label>
          <ul
            aria-label={t(($) => $.views.map.label, { resource: label.resource(def) })}
            className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-1.5 [scrollbar-width:thin]"
          >
            {listed.map(({ row, place }) => (
              <PlaceItem
                key={place.id}
                view={view}
                row={row}
                id={place.id}
                title={titles.get(place.id)}
                facts={facts}
                active={activeId === place.id}
                onHover={setHovered}
              />
            ))}
          </ul>
          <MoreRows rows={rows} />
          {missing === 0 && !partial ? null : (
            <p className="flex h-8 shrink-0 items-center gap-3 border-t border-border px-3 text-xs text-text-secondary">
              {partial ? (
                <span>
                  {t(($) => $.views.map.partial, { shown: shown.length, total: rows.total })}
                </span>
              ) : null}
              {missing === 0 ? null : (
                <span>{t(($) => $.views.map.noPlace, { count: missing })}</span>
              )}
            </p>
          )}
        </div>
        <div
          className={cn(
            "relative min-h-[var(--map-min-height,20rem)] min-w-0 flex-1",
            list && "max-md:h-1/2",
          )}
        >
          <MapCanvas
            label={t(($) => $.views.map.label, { resource: label.resource(def) })}
            {...(frame === undefined
              ? {}
              : {
                  bounds: [
                    [frame[0], frame[1]],
                    [frame[2], frame[3]],
                  ],
                })}
            onMove={(map) => setViewport(viewportOf(map))}
          >
            {route && path.length > 1 ? (
              <MapRoute id={`${def.name}-route`} coordinates={curvedRoute(path)} />
            ) : null}
            <Pins
              view={view}
              places={places}
              viewport={viewport}
              hovered={hovered}
              activeId={activeId}
              titles={titles}
              names={names}
              fixed={route}
            />
          </MapCanvas>
        </div>
      </div>
    </ViewFrame>
  );
}

function ownFacts(
  def: ResourceDef,
  row: Readonly<Record<string, unknown>>,
  facts: readonly FieldDef[],
): readonly FieldDef[] {
  const naming = new Set(nameRelations(def, row).map((relation) => relation.field.name));
  return facts.filter((field) => !naming.has(field.name));
}

export function MapView(props: MapViewProps): ReactElement | null {
  const view = useViewContext(props);
  if (view === undefined) return null;
  return (
    <MapBody
      key={view.def.name}
      view={view}
      {...(props.list === undefined ? {} : { list: props.list })}
      {...(props.route === undefined ? {} : { route: props.route })}
      {...(props.activeId === undefined ? {} : { activeId: props.activeId })}
    />
  );
}
