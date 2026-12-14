import type { FieldDef } from "@admigo/core";

export type Rule = NonNullable<FieldDef["visibleWhen"]>;

export type ThreadBadge =
  | { readonly when?: Rule; readonly label: string; readonly field?: never }
  | { readonly when?: Rule; readonly field: string; readonly label?: never };

export interface ThreadSettings {
  readonly align?: { readonly by: string; readonly end: string | readonly string[] };
  readonly badges?: readonly ThreadBadge[];
  readonly meta?: readonly string[];
  readonly link?: Exclude<NonNullable<FieldDef["link"]>, string>;
  readonly pageSize?: number;
  readonly items?: string;
  readonly description?: string;
}

export type ThreadsSettings = Readonly<Record<string, ThreadSettings | false>>;
