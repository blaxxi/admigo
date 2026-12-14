export interface LifecycleTimelineSetting {
  readonly steps?: readonly string[];
  readonly historyField?: string;
  readonly toField?: string;
  readonly atField?: string;
  readonly fallbacks?: Readonly<Record<string, string>>;
}
