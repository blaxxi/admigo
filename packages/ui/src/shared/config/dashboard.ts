import type { PeriodCompare, PeriodPreset } from "@/shared/lib";

export interface DashboardSettings {
  readonly primary?: string;
  readonly period?: PeriodPreset;
  readonly presets?: readonly PeriodPreset[];
  readonly compare?: PeriodCompare;
}
