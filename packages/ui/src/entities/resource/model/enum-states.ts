import { nameWords } from "@admigo/core/primitives";
import type { FieldDef, ResourceDef } from "@admigo/core";
import type { StatusStyle, StatusStyles } from "@/shared/config";
import { valueIdentityHue } from "@/shared/lib";
import { valueHueKey } from "./value-hue";

const STATE_NAMES: ReadonlySet<string> = new Set([
  "status",
  "state",
  "health",
  "condition",
  "stage",
  "phase",
  "result",
  "outcome",
]);

const NEGATIONS: ReadonlySet<string> = new Set(["not", "no", "non"]);

const MEANINGS: readonly (readonly [StatusStyle, ReadonlySet<string>])[] = [
  [
    { glyph: "alert", hue: "red" },
    new Set([
      "failed",
      "failure",
      "fail",
      "error",
      "errored",
      "errors",
      "down",
      "broken",
      "invalid",
      "rejected",
      "declined",
      "blocked",
      "critical",
      "unhealthy",
      "timeout",
      "crashed",
      "dead",
      "overdue",
      "lost",
      "refused",
    ]),
  ],
  [
    { glyph: "dashed", hue: "amber" },
    new Set([
      "pending",
      "waiting",
      "queued",
      "scheduled",
      "stale",
      "degraded",
      "warning",
      "warn",
      "partial",
      "retrying",
      "slow",
      "expiring",
      "review",
      "hold",
    ]),
  ],
  [
    { glyph: "half", hue: "blue" },
    new Set([
      "running",
      "processing",
      "progress",
      "sending",
      "syncing",
      "importing",
      "exporting",
      "building",
      "deploying",
      "started",
      "ongoing",
    ]),
  ],
  [
    { glyph: "slashed", hue: "neutral" },
    new Set([
      "off",
      "disabled",
      "inactive",
      "paused",
      "stopped",
      "cancelled",
      "canceled",
      "archived",
      "expired",
      "revoked",
      "suspended",
      "offline",
      "unconfigured",
      "unknown",
      "none",
      "skipped",
      "closed",
      "draft",
      "idle",
      "disconnected",
      "unverified",
      "unavailable",
    ]),
  ],
  [
    { glyph: "check", hue: "green" },
    new Set([
      "ok",
      "okay",
      "healthy",
      "up",
      "online",
      "active",
      "enabled",
      "on",
      "live",
      "fresh",
      "done",
      "complete",
      "completed",
      "success",
      "successful",
      "succeeded",
      "passed",
      "verified",
      "approved",
      "accepted",
      "delivered",
      "shipped",
      "paid",
      "resolved",
      "available",
      "ready",
      "published",
      "connected",
      "configured",
      "valid",
      "synced",
      "current",
    ]),
  ],
];

const CALLED_OFF: ReadonlySet<string> = new Set([
  "cancelled",
  "canceled",
  "aborted",
  "voided",
  "void",
  "terminated",
]);

const SWITCHED_OFF: StatusStyle = { glyph: "slashed", hue: "neutral" };

function isStateField(field: FieldDef): boolean {
  return field.type === "enum" && STATE_NAMES.has(nameWords(field.name).at(-1) ?? "");
}

function stateStyle(def: ResourceDef, field: FieldDef, value: string): StatusStyle {
  const words = nameWords(value);
  if (words.some((word) => NEGATIONS.has(word))) return SWITCHED_OFF;
  const known = MEANINGS.find(([, meant]) => words.some((word) => meant.has(word)));
  return (
    known?.[0] ?? {
      glyph: "filled",
      hue: valueIdentityHue(valueHueKey(def.name, field.name, value)),
    }
  );
}

export function endsBadly(value: string): boolean {
  const words = nameWords(value);
  const failures = MEANINGS[0]?.[1];
  return words.some((word) => CALLED_OFF.has(word) || (failures?.has(word) ?? false));
}

export function inferStatuses(
  defs: readonly ResourceDef[],
  configured: StatusStyles,
): StatusStyles {
  const inferred = defs.flatMap((def) =>
    def.fields
      .filter(
        (field) => isStateField(field) && configured[`${def.name}.${field.name}`] === undefined,
      )
      .map((field) => [
        `${def.name}.${field.name}`,
        Object.fromEntries(
          (field.enumValues ?? []).map((value) => [
            String(value),
            stateStyle(def, field, String(value)),
          ]),
        ),
      ]),
  );
  return inferred.length === 0 ? configured : { ...Object.fromEntries(inferred), ...configured };
}
