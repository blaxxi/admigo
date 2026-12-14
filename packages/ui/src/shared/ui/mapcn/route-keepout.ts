import type { SymbolLayerSpecification } from "maplibre-gl";

const SPACING_PX = 10;
const ICON_PX = 12;

export const ROUTE_KEEPOUT_ICON_PX = ICON_PX;

export function routeKeepoutImage(id: string): string {
  return `${id}-keepout-blank`;
}

export function routeKeepout(id: string): SymbolLayerSpecification {
  return {
    id: `${id}-keepout`,
    type: "symbol",
    source: `${id}-source`,
    layout: {
      "symbol-placement": "line",
      "symbol-spacing": SPACING_PX,
      "icon-image": routeKeepoutImage(id),
      "icon-allow-overlap": true,
      "icon-ignore-placement": false,
      "icon-rotation-alignment": "map",
    },
  };
}
