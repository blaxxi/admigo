export interface GlobalSearchSettings {
  readonly title: string;
  readonly subtitle?: string;
  readonly limit?: number;
  readonly group?: string;
  readonly icon?: "resource" | "record";
  readonly subtitleStyle?: "inline" | "end" | "mono-end";
}
