import type { AdmigoAppProps } from "@admigo/ui";

type Statuses = NonNullable<NonNullable<AdmigoAppProps["display"]>["statuses"]>;

export const statuses = {
  "trips.status": {
    PLANNED: { glyph: "dashed", hue: "neutral" },
    DISPATCHED: { glyph: "dashed", hue: "blue" },
    IN_TRANSIT: { glyph: "half", hue: "teal" },
    DELAYED: { glyph: "half", hue: "amber" },
    DELIVERED: { glyph: "check", hue: "green" },
    CANCELLED: { glyph: "slashed", hue: "red" },
  },
  "vehicles.status": {
    AVAILABLE: { glyph: "check", hue: "green" },
    ON_ROUTE: { glyph: "half", hue: "blue" },
    MAINTENANCE: { glyph: "boxed", hue: "amber" },
    OFFLINE: { glyph: "slashed", hue: "neutral" },
  },
  "incidents.severity": {
    LOW: { glyph: "signal-low", hue: "neutral" },
    MEDIUM: { glyph: "signal-medium", hue: "amber" },
    HIGH: { glyph: "signal-high", hue: "orange" },
    CRITICAL: { glyph: "alert", hue: "red" },
  },
} as const satisfies Statuses;
