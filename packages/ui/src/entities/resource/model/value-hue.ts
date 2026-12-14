import { statusStyle } from "@/shared/config";
import type { StatusHue, StatusStyles } from "@/shared/config";
import { valueIdentityHue } from "@/shared/lib";

export function valueHueKey(resource: string, field: string, value: unknown): string {
  return `${resource}.${field}:${String(value)}`;
}

export function valueHue(
  statuses: StatusStyles,
  resource: string,
  field: string,
  value: unknown,
): StatusHue {
  return (
    statusStyle(statuses, resource, field, value)?.hue ??
    valueIdentityHue(valueHueKey(resource, field, value))
  );
}
