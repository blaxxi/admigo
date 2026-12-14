import type * as MapLibreGL from "maplibre-gl";
import { cn } from "cn";
import { isEqual } from "es-toolkit/predicate";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { ROUTE_KEEPOUT_ICON_PX, routeKeepout, routeKeepoutImage } from "./route-keepout";

type MapLibreModule = typeof MapLibreGL;
type Theme = "light" | "dark";

const STYLES: Readonly<Record<Theme, string>> = {
  light: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
};

let maplibrePromise: Promise<MapLibreModule> | null = null;

function loadMapLibre(): Promise<MapLibreModule> {
  maplibrePromise ??= import("maplibre-gl").catch((error: unknown) => {
    maplibrePromise = null;
    throw error;
  });
  return maplibrePromise;
}

function documentTheme(): Theme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

function useDocumentTheme(): Theme {
  const [theme, setTheme] = useState<Theme>(documentTheme);
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(documentTheme()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);
  return theme;
}

interface MapContextValue {
  readonly map: MapLibreGL.Map | null;
  readonly lib: MapLibreModule | null;
  readonly loaded: boolean;
}

const MapContext = createContext<MapContextValue | null>(null);

export function useMap(): MapContextValue {
  const context = useContext(MapContext);
  if (context === null) throw new Error("useMap must be used within a Map component.");
  return context;
}

export interface MapProps {
  readonly children?: ReactNode;
  readonly className?: string;
  readonly label: string;
  readonly bounds?: MapLibreGL.LngLatBoundsLike;
  readonly onMove?: (map: MapLibreGL.Map) => void;
}

const EDGE_PX = 48;
const LABEL_ROOM_PX = 168;

function fitPadding(container: HTMLElement): MapLibreGL.PaddingOptions {
  const rtl = getComputedStyle(container).direction === "rtl";
  return {
    top: EDGE_PX,
    bottom: EDGE_PX,
    left: rtl ? LABEL_ROOM_PX : EDGE_PX,
    right: rtl ? EDGE_PX : LABEL_ROOM_PX,
  };
}

export function Map({ children, className, label, bounds, onMove }: MapProps): ReactNode {
  const container = useRef<HTMLDivElement>(null);
  const [lib, setLib] = useState<MapLibreModule | null>(null);
  const [map, setMap] = useState<MapLibreGL.Map | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [settled, setSettled] = useState(false);
  const theme = useDocumentTheme();
  const initial = useRef({ theme, bounds });
  const moved = useRef(onMove);
  useEffect(() => {
    moved.current = onMove;
  }, [onMove]);
  useEffect(() => {
    let cancelled = false;
    let instance: MapLibreGL.Map | undefined;
    let styled = false;
    void loadMapLibre().then((loadedLib) => {
      if (cancelled || container.current === null) return;
      instance = new loadedLib.Map({
        container: container.current,
        style: STYLES[initial.current.theme],
        renderWorldCopies: false,
        attributionControl: { compact: true },
        ...(initial.current.bounds === undefined
          ? { center: [0, 20], zoom: 1 }
          : {
              bounds: initial.current.bounds,
              fitBoundsOptions: { padding: fitPadding(container.current), maxZoom: 12 },
            }),
      });
      instance.on("load", () => {
        container.current
          ?.querySelector(".maplibregl-ctrl-attrib")
          ?.classList.remove("maplibregl-compact-show");
        styled = true;
        setLoaded(true);
        setSettled(instance?.isMoving() !== true);
        if (instance !== undefined) moved.current?.(instance);
      });
      instance.on("movestart", () => setSettled(false));
      instance.on("moveend", () => setSettled(styled));
      instance.on("moveend", () => {
        if (instance !== undefined) moved.current?.(instance);
      });
      moved.current?.(instance);
      setLib(loadedLib);
      setMap(instance);
    });
    return () => {
      cancelled = true;
      instance?.remove();
      setLoaded(false);
      setSettled(false);
      setMap(null);
    };
  }, []);
  const style = useRef(theme);
  useEffect(() => {
    if (map === null || style.current === theme) return;
    style.current = theme;
    map.setStyle(STYLES[theme]);
  }, [map, theme]);
  const value = useMemo(() => ({ map, lib, loaded }), [map, lib, loaded]);
  return (
    <MapContext.Provider value={value}>
      <div
        ref={container}
        role="region"
        aria-label={label}
        aria-busy={!settled}
        className={cn(
          "relative size-full [&_.maplibregl-ctrl-attrib_a]:transition-colors [&_.maplibregl-ctrl-attrib_a]:duration-fast",
          className,
        )}
      >
        {map === null ? null : children}
      </div>
    </MapContext.Provider>
  );
}

export interface MapMarkerProps {
  readonly longitude: number;
  readonly latitude: number;
  readonly children: ReactNode;
}

export function MapMarker({ longitude, latitude, children }: MapMarkerProps): ReactNode {
  const { map, lib } = useMap();
  const marker = useMemo(
    () =>
      lib === null
        ? null
        : new lib.Marker({ element: document.createElement("div") }).setLngLat([
            longitude,
            latitude,
          ]),
    [lib, longitude, latitude],
  );
  useEffect(() => {
    if (map === null || marker === null) return undefined;
    marker.addTo(map);
    return () => {
      marker.remove();
    };
  }, [map, marker]);
  if (marker === null) return null;
  return createPortal(children, marker.getElement());
}

export interface MapRouteProps {
  readonly id: string;
  readonly coordinates: readonly (readonly [number, number])[];
}

const ROUTE_WIDTH = 3;

function cssColor(element: HTMLElement): string {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (context === null) return "#000000";
  context.fillStyle = getComputedStyle(element).color;
  context.fillRect(0, 0, 1, 1);
  const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;
  return `rgb(${red}, ${green}, ${blue})`;
}

export function MapRoute({ id, coordinates }: MapRouteProps): ReactNode {
  const { map, loaded } = useMap();
  const swatch = useRef<HTMLSpanElement>(null);
  const line = useMemo(
    () => ({
      type: "Feature" as const,
      properties: {},
      geometry: { type: "LineString" as const, coordinates: coordinates.map(([x, y]) => [x, y]) },
    }),
    [coordinates],
  );
  useEffect(() => {
    if (map === null || !loaded || swatch.current === null) return undefined;
    const color = cssColor(swatch.current);
    const source = `${id}-source`;
    const draw = () => {
      if (map.getSource(source) === undefined)
        map.addSource(source, { type: "geojson", data: line });
      if (map.getLayer(id) === undefined) {
        map.addLayer({
          id,
          type: "line",
          source,
          layout: { "line-join": "round", "line-cap": "round" },
          paint: { "line-color": color, "line-width": ROUTE_WIDTH, "line-opacity": 0.85 },
        });
      }
      const image = routeKeepoutImage(id);
      if (!map.hasImage(image))
        map.addImage(image, {
          width: ROUTE_KEEPOUT_ICON_PX,
          height: ROUTE_KEEPOUT_ICON_PX,
          data: new Uint8Array(ROUTE_KEEPOUT_ICON_PX * ROUTE_KEEPOUT_ICON_PX * 4),
        });
      const keepout = routeKeepout(id);
      if (map.getLayer(keepout.id) === undefined) map.addLayer(keepout);
    };
    draw();
    map.on("style.load", draw);
    return () => {
      map.off("style.load", draw);
      const keepout = routeKeepout(id).id;
      if (map.getLayer(keepout) !== undefined) map.removeLayer(keepout);
      if (map.getLayer(id) !== undefined) map.removeLayer(id);
      if (map.getSource(source) !== undefined) map.removeSource(source);
    };
  }, [map, loaded, id, line]);
  return <span ref={swatch} hidden className="text-primary" />;
}

export interface MapKeepoutFeature {
  readonly type: "Feature";
  readonly properties: { readonly size: number; readonly label: string };
  readonly geometry: { readonly type: "Point"; readonly coordinates: readonly [number, number] };
}

export interface MapKeepoutProps {
  readonly id: string;
  readonly features: readonly MapKeepoutFeature[];
}

const KEEPOUT_ICON_PX = 32;
const KEEPOUT_LABEL_EM = 0.9;

export function MapKeepout({ id, features }: MapKeepoutProps): null {
  const { map, loaded } = useMap();
  const [drawn, setDrawn] = useState(features);
  if (drawn !== features && !isEqual(drawn, features)) setDrawn(features);
  const data = useMemo(
    () => ({
      type: "FeatureCollection" as const,
      features: drawn.map((feature) => ({
        type: "Feature" as const,
        properties: {
          size: feature.properties.size / KEEPOUT_ICON_PX,
          label: feature.properties.label,
        },
        geometry: { type: "Point" as const, coordinates: [...feature.geometry.coordinates] },
      })),
    }),
    [drawn],
  );
  useEffect(() => {
    if (map === null || !loaded) return undefined;
    const source = `${id}-source`;
    const image = `${id}-blank`;
    const draw = () => {
      if (!map.hasImage(image))
        map.addImage(image, {
          width: KEEPOUT_ICON_PX,
          height: KEEPOUT_ICON_PX,
          data: new Uint8Array(KEEPOUT_ICON_PX * KEEPOUT_ICON_PX * 4),
        });
      const known = map.getSource(source);
      if (known === undefined) map.addSource(source, { type: "geojson", data });
      else if ("setData" in known && typeof known.setData === "function") known.setData(data);
      if (map.getLayer(id) === undefined) {
        map.addLayer({
          id,
          type: "symbol",
          source,
          layout: {
            "icon-image": image,
            "icon-size": ["get", "size"],
            "icon-allow-overlap": true,
            "icon-ignore-placement": false,
            "text-field": ["get", "label"],
            "text-size": 11,
            "text-font": ["Noto Sans Regular"],
            "text-anchor": "left",
            "text-offset": [KEEPOUT_LABEL_EM, 0],
            "text-allow-overlap": true,
            "text-ignore-placement": false,
            "text-optional": true,
          },
          paint: { "text-opacity": 0 },
        });
      }
    };
    draw();
    map.on("style.load", draw);
    return () => {
      map.off("style.load", draw);
    };
  }, [map, loaded, id, data]);
  useEffect(() => {
    if (map === null) return undefined;
    const source = `${id}-source`;
    return () => {
      if (map.getLayer(id) !== undefined) map.removeLayer(id);
      if (map.getSource(source) !== undefined) map.removeSource(source);
    };
  }, [map, id]);
  return null;
}
