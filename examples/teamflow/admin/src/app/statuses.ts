import type { AdmigoAppProps } from "@admigo/ui";

type Statuses = NonNullable<NonNullable<AdmigoAppProps["display"]>["statuses"]>;

export const statuses = {
  "tasks.status": {
    backlog: { glyph: "dashed", hue: "neutral" },
    todo: { glyph: "dashed", hue: "blue" },
    in_progress: { glyph: "half", hue: "amber" },
    review: { glyph: "half", hue: "violet" },
    done: { glyph: "check", hue: "green" },
  },
  "tasks.priority": {
    low: { glyph: "signal-low", hue: "neutral" },
    medium: { glyph: "signal-medium", hue: "blue" },
    high: { glyph: "signal-high", hue: "amber" },
    urgent: { glyph: "alert", hue: "red" },
  },
  "projects.status": {
    planned: { glyph: "dashed", hue: "neutral" },
    active: { glyph: "half", hue: "violet" },
    paused: { glyph: "slashed", hue: "amber" },
    done: { glyph: "check", hue: "green" },
  },
  "invitations.status": {
    pending: { glyph: "dashed", hue: "amber" },
    accepted: { glyph: "check", hue: "green" },
    revoked: { glyph: "slashed", hue: "neutral" },
    expired: { glyph: "boxed", hue: "neutral" },
  },
} as const satisfies Statuses;
