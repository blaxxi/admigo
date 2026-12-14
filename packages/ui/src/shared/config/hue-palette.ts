import { formatColor, parseColor } from "./color";
import { defaultTheme } from "./theme";
import { ENTITY_HUES } from "./tokens";
import type { EntityHue } from "./tokens";

export interface PaletteSwatch {
  readonly hue: EntityHue;
  readonly hex: string;
}

export const HUE_PALETTE: readonly PaletteSwatch[] = ENTITY_HUES.map((hue) => ({
  hue,
  hex: formatColor(parseColor(defaultTheme.hues[hue].light.dot), "hex"),
}));
