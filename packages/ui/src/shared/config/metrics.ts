import type { Query } from "@admigo/core";
import type { ReactNode } from "react";
import type { Rule } from "./threads";

export type MetricFilter = Query["filters"][number];

export type MetricPolarity = "up-good" | "down-good" | "neutral";

export type ListMeta = Readonly<Record<string, unknown>>;

export type MetaTone = "info" | "success" | "warning" | "error";

export interface ListBannerContent {
  readonly tone: MetaTone;
  readonly title: string;
  readonly description?: string;
  readonly action?: ReactNode;
}

export type ListBannerRule = (meta: ListMeta) => ListBannerContent | undefined;

export type BannerSettings = Readonly<Record<string, ListBannerRule>>;

export type MetricLine =
  string | (Readonly<Partial<Record<Intl.LDMLPluralRule, string>>> & { readonly other: string });

export type MetricZero =
  string | { readonly text: string; readonly tone?: MetaTone; readonly when?: Rule };

export type BandMetric =
  | {
      readonly kind: "count";
      readonly label?: string;
      readonly time?: string;
      readonly line?: MetricLine;
    }
  | {
      readonly kind: "breakdown";
      readonly field: string;
      readonly label?: string;
      readonly line?: MetricLine;
    }
  | {
      readonly kind: "value";
      readonly metric: `sum:${string}` | `average:${string}`;
      readonly label?: string;
      readonly time?: string;
      readonly polarity?: MetricPolarity;
      readonly name?: string;
      readonly line?: MetricLine;
    }
  | {
      readonly kind: "filter";
      readonly label: string;
      readonly filters: readonly MetricFilter[];
      readonly each?: string;
      readonly where?: Rule;
      readonly hint?: string;
      readonly counts?: Readonly<Record<string, Rule>>;
      readonly polarity?: MetricPolarity;
      readonly name?: string;
      readonly zero?: MetricZero;
      readonly line?: MetricLine;
      readonly tone?: MetaTone;
    }
  | {
      readonly kind: "meta";
      readonly label: string;
      readonly value: string | ((meta: ListMeta) => number | undefined);
      readonly hint?: (meta: ListMeta) => string | undefined;
      readonly tone?: MetaTone | ((value: number, meta: ListMeta) => MetaTone | undefined);
      readonly line?: MetricLine;
    }
  | {
      readonly kind: "custom";
      readonly label: string;
      readonly render: (scope: {
        readonly filters: readonly MetricFilter[];
        readonly search?: string;
      }) => ReactNode;
    };

export type MetricsSettings = Readonly<Record<string, readonly BandMetric[] | boolean>>;
