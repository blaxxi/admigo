import type { FieldDef, Id, Query } from "@admigo/core";
import { createContext, use, useMemo } from "react";
import type { ComponentType, ReactElement, ReactNode } from "react";
import type { ListArchetype, RecordShape, ScopeSetting } from "./archetypes";
import type { DashboardSettings } from "./dashboard";
import type { DocumentSettings, FormSettings, PickSettings } from "./forms";
import type { MetricPolarity } from "./metrics";
import { findKind, kindFormat } from "./kinds";
import type { FaviconProvider, FieldSettings, KindFormat, KindParts } from "./kinds";
import { useFormat } from "@/shared/i18n";
import type { BannerSettings, MetaTone, MetricsSettings } from "./metrics";
import type { OperationSectionSource } from "./sections";
import type { ResourceIconName } from "./icon-names";
import type { HomeLink } from "./home";
import type { NavigationGroup } from "./navigation";
import type { NavBadgeSource, PageNav } from "./pages";
import type { StatusHue } from "./tokens";
import type { Rule, ThreadsSettings } from "./threads";
import type { CardSettings } from "./cards";

export const STATUS_GLYPHS = [
  "dashed",
  "half",
  "check",
  "filled",
  "reverted",
  "slashed",
  "boxed",
  "signal-low",
  "signal-medium",
  "signal-high",
  "alert",
] as const;

export type StatusGlyphKind = (typeof STATUS_GLYPHS)[number];

export interface StatusStyle {
  readonly glyph: StatusGlyphKind;
  readonly hue: StatusHue;
}

export type StatusStyles = Readonly<Record<string, Readonly<Record<string, StatusStyle>>>>;

export type BrandMarkVariant = "default" | "mono";

export interface BrandMark {
  readonly icon: ComponentType<{
    readonly variant?: BrandMarkVariant;
    readonly className?: string;
    readonly "aria-hidden"?: boolean;
  }>;
  readonly light?: BrandMarkVariant;
  readonly dark?: BrandMarkVariant;
}

export type BrandMarks = Readonly<Record<string, Readonly<Record<string, BrandMark>>>>;

export function titled(settings: DocumentTitleSettings, page: string, brand: string): string {
  return settings.template === undefined || page === ""
    ? [page, brand].filter(Boolean).join(settings.separator)
    : settings.template.replaceAll("{page}", page).replaceAll("{brand}", brand);
}

export interface DocumentTitleSettings {
  readonly separator: string;
  readonly suffix: boolean;
  readonly favicon?: string;
  readonly template?: string;
  readonly rootCrumb?: boolean;
  readonly crumbCount?: boolean;
}

export type FieldKeyed<T> = Readonly<Record<string, T>>;

export interface RowChildren {
  readonly children: string;
  readonly resource?: string;
}

export interface CutoffSettings {
  readonly after: number;
  readonly label: string;
  readonly countWhen?: Rule;
}

export interface BoardColumnSettings {
  readonly summary?: { readonly label: string; readonly when: Rule; readonly help?: string };
  readonly sort?: readonly { readonly field: string; readonly dir: "asc" | "desc" }[];
  readonly fold?: { readonly when: Rule; readonly label?: string };
}

export interface MachineTranslationRequest {
  readonly text: string;
  readonly from: string;
  readonly to: string;
  readonly field: string;
  readonly resource?: string;
  readonly signal: AbortSignal;
}

export type MachineTranslate = (request: MachineTranslationRequest) => Promise<string>;

export interface RecordSectionContext {
  readonly resource: string;
  readonly id: string;
  readonly record: Readonly<Record<string, unknown>>;
}

export interface RecordFieldSectionContext extends RecordSectionContext {
  readonly field: string;
  readonly value: unknown;
}

type LinkRoute = NonNullable<Exclude<NonNullable<FieldDef["link"]>, string>["to"]>;

interface CountPlace {
  readonly label: string;
  readonly icon?: ReactNode;
  readonly href?: string;
  readonly to?: LinkRoute;
}

export type RelatedCount = CountPlace &
  (
    | {
        readonly resource: string;
        readonly filters?: Readonly<Record<string, string>>;
        readonly count?: undefined;
      }
    | {
        readonly count: string | ((record: Readonly<Record<string, unknown>>) => number);
        readonly resource?: undefined;
        readonly filters?: undefined;
      }
  );

export type SectionTone = "attention" | "danger" | "positive";

export interface SectionToneRule {
  readonly when: Rule;
  readonly tone: SectionTone;
}

interface SectionPlace {
  readonly id: string;
  readonly title?: string | ((context: RecordSectionContext) => string | false);
  readonly description?: string | ((context: RecordSectionContext) => string | undefined);
  readonly tone?:
    | SectionTone
    | readonly SectionToneRule[]
    | ((context: RecordSectionContext) => SectionTone | undefined);
  readonly icon?: ReactNode;
  readonly actions?: ReactNode | ((context: RecordSectionContext) => ReactNode);
  readonly more?: { readonly label: string; readonly tab: string };
  readonly visibleWhen?: Rule;
  readonly after?: string;
  readonly before?: string;
  readonly column?: "main" | "side";
}

export type RecordSectionField =
  string | { readonly label: string; readonly fields: readonly string[] };

export type RecordSectionSlot = SectionPlace &
  (
    | {
        readonly render: (context: RecordSectionContext) => ReactNode;
        readonly counts?: never;
        readonly fields?: never;
      }
    | { readonly counts: readonly RelatedCount[]; readonly render?: never; readonly fields?: never }
    | {
        readonly fields: readonly RecordSectionField[];
        readonly labels?: false;
        readonly collapsed?: string;
        readonly render?: never;
        readonly counts?: never;
      }
  );

export interface RecordTabPreview {
  readonly relation: string;
  readonly limit?: number;
  readonly columns?: readonly string[];
  readonly more?: { readonly label: string; readonly tab: string };
}

export interface RecordTabGroup {
  readonly id: string;
  readonly label: string;
  readonly tabs: readonly {
    readonly id: string;
    readonly label: string;
    readonly items: readonly string[];
  }[];
}

export type RecordTabItem = string | RecordTabPreview | RecordTabGroup;

export interface RecordTabSetting {
  readonly id: string;
  readonly label: string;
  readonly items?: readonly RecordTabItem[];
  readonly count?:
    false | string | ((record: Readonly<Record<string, unknown>>) => number | undefined);
}

export type RecordHeaderItem =
  | string
  | {
      readonly field: string;
      readonly when?: Rule;
      readonly prefix?: string;
      readonly as?: "badge";
      readonly tone?: "neutral" | "info" | "positive" | "warning" | "danger";
    };

export type RecordNumberSetting =
  | { readonly label: string; readonly field: string }
  | { readonly label: string; readonly relation: string };

export interface RecordNotice {
  readonly when: Rule;
  readonly from?: "record" | "created";
  readonly title: string;
  readonly body?: string;
  readonly tone?: MetaTone;
  readonly action?: string;
  readonly actionLabel?: string;
}

export type RecordBarAction =
  string | { readonly action: string; readonly shortLabel?: string; readonly tone?: "danger" };

export interface RecordMenuGroup {
  readonly label?: string;
  readonly items: readonly string[];
}

export interface RecordHeaderActions {
  readonly actions?: readonly RecordBarAction[];
  readonly primary?: string;
  readonly menu?: readonly RecordMenuGroup[];
  readonly copyItems?: false;
}

export interface RecordActionBar extends RecordHeaderActions {
  readonly status?: string | ((record: Readonly<Record<string, unknown>>) => ReactNode);
  readonly feedback?: "bar";
}

export type PageCrumb =
  | { readonly label: string; readonly to?: string }
  | { readonly resource: string; readonly id?: Id };

export interface RecordPeekContentProps {
  readonly resource: string;
  readonly id: string;
  readonly record: Readonly<Record<string, unknown>>;
  readonly position?: number;
  readonly total?: number;
  readonly previous?: () => void;
  readonly next?: () => void;
}

export type FaceSite = string | ((record: Readonly<Record<string, unknown>>) => string | undefined);

export interface RecordFaceSettings {
  readonly site?: FaceSite;
}

export interface RecordSettings {
  readonly shape?: RecordShape;
  readonly face?: RecordFaceSettings;
  readonly peek?: ComponentType<RecordPeekContentProps>;
  readonly title?: string | ((record: Readonly<Record<string, unknown>>) => string | undefined);
  readonly documentTitle?: string | ((record: Readonly<Record<string, unknown>>) => string);
  readonly crumbs?: (record: Readonly<Record<string, unknown>>) => readonly PageCrumb[];
  readonly actionBar?: RecordActionBar;
  readonly headerActions?: RecordHeaderActions;
  readonly notices?: readonly RecordNotice[];
  readonly tabs?: readonly RecordTabSetting[];
  readonly header?: readonly RecordHeaderItem[];
  readonly facts?: readonly string[];
  readonly numbers?: readonly RecordNumberSetting[];
  readonly loading?: { readonly columns?: readonly string[] };
  readonly errorMessages?: RecordErrorMessages;
  readonly errorVariant?: "page" | "alert";
}

export type RecordErrorState =
  | "default"
  | "network"
  | "server"
  | "forbidden"
  | "notFound"
  | "conflict"
  | "unauthorized"
  | "validation"
  | "generic";

export type RecordErrorMessages = Partial<
  Record<RecordErrorState, { readonly title?: string; readonly description?: string }>
>;

export function recordSettings(records: Settings["records"], resource: string): RecordSettings {
  const own = records?.[resource];
  return typeof own === "string" ? { shape: own } : (own ?? {});
}

export type RecordFieldSectionRender = (context: RecordFieldSectionContext) => ReactNode;

export interface RecordSections {
  readonly add?: readonly RecordSectionSlot[];
  readonly reads?: readonly OperationSectionSource[];
  readonly replace?: Readonly<
    Record<
      string,
      | RecordFieldSectionRender
      | {
          readonly render: RecordFieldSectionRender;
          readonly whenEmpty?: boolean;
          readonly tone?:
            SectionTone | ((context: RecordFieldSectionContext) => SectionTone | undefined);
        }
    >
  >;
}

export interface ListSectionContext {
  readonly resource: string;
  readonly query: Query;
  readonly setQuery: (query: Query) => void;
}

export type RowTone = "accent" | "highlight" | "positive" | "warning" | "danger" | "muted";

export interface RowToneRule {
  readonly when: Rule;
  readonly tone: RowTone;
  readonly fill?: boolean;
}

export interface ListSettings {
  readonly before?: ReactNode | ((context: ListSectionContext) => ReactNode);
  readonly rowTones?: readonly RowToneRule[];
  readonly open?: Exclude<NonNullable<FieldDef["link"]>, string>;
  readonly metricsLayout?: "tiles" | "line";
  readonly rowDetails?: { readonly fields: readonly string[] };
  readonly paging?: "pages" | "more";
  readonly pager?: "buttons" | "links";
  readonly end?: string;
}

export interface NotFoundSettings {
  readonly action?: { readonly label?: string; readonly href?: string };
}

export interface Settings {
  readonly brand: {
    readonly name: string;
    readonly logoUrl?: string;
    readonly caption?: string;
    readonly href?: string;
  };
  readonly notFound?: NotFoundSettings;
  readonly title: DocumentTitleSettings;
  readonly statuses: StatusStyles;
  readonly marks: BrandMarks;
  readonly attribution: boolean;
  readonly attention: Readonly<Record<string, string>>;
  readonly boards: Readonly<Record<string, string>>;
  readonly boardColumns?: Readonly<Record<string, BoardColumnSettings>>;
  readonly cutoffs?: Readonly<Record<string, CutoffSettings>>;
  readonly rows?: Readonly<Record<string, RowChildren>>;
  readonly tabs?: Readonly<Record<string, readonly string[]>>;
  readonly remember?: boolean | Readonly<Record<string, boolean>>;
  readonly views?: Readonly<Record<string, ListArchetype>>;
  readonly scopes?: Readonly<Record<string, ScopeSetting>>;
  readonly records?: Readonly<Record<string, RecordShape | RecordSettings>>;
  readonly icons: Readonly<Record<string, ResourceIconName | ReactElement>>;
  readonly navigation?: readonly NavigationGroup[];
  readonly unlisted?: readonly string[];
  readonly pages?: readonly PageNav[];
  readonly badges?: readonly NavBadgeSource[];
  readonly ranges?: Readonly<Record<string, readonly (readonly [string, string])[]>>;
  readonly kinds?: readonly KindParts[];
  readonly fields?: FieldSettings;
  readonly favicons?: FaviconProvider | false;
  readonly forms?: Readonly<Record<string, FormSettings>>;
  readonly picks?: PickSettings;
  readonly polarity?: Readonly<Record<string, MetricPolarity>>;
  readonly documents?: DocumentSettings;
  readonly sections?: Readonly<Record<string, RecordSections>>;
  readonly lists?: Readonly<Record<string, ListSettings>>;
  readonly cards?: Readonly<Record<string, CardSettings>>;
  readonly dashboard?: DashboardSettings | false;
  readonly metrics?: MetricsSettings;
  readonly banners?: BannerSettings;
  readonly threads?: ThreadsSettings;
  readonly home?: ComponentType;
  readonly homeLink?: HomeLink;
  readonly translate?: MachineTranslate;
  readonly signIn?: ComponentType;
  readonly embedded?: boolean;
}

const SettingsContext = createContext<Settings | undefined>(undefined);

export const SettingsProvider = SettingsContext;

export const ADMIGO_SITE = "https://admigo.dev";

export function useSettings(): Settings {
  const settings = use(SettingsContext);
  if (settings === undefined) throw new Error("SettingsProvider is missing above this component.");
  return settings;
}

export function useFieldKind(field: FieldDef, resource: string | undefined): KindParts | undefined {
  return findKind(useSettings(), field, resource);
}

export function useKindFormat(resource: string | undefined): KindFormat {
  const formats = useFormat();
  return useMemo(() => kindFormat(formats, resource), [formats, resource]);
}

const ORDINAL_FIELD = /(priority|severity|urgency|importance|impact)$/i;
const SIGNALS: readonly StatusGlyphKind[] = ["signal-low", "signal-medium", "signal-high"];
const ORDINAL_GLYPHS: ReadonlySet<StatusGlyphKind> = new Set([...SIGNALS, "alert"]);
const ALERT_FROM = 4;

function levelGlyph(index: number, count: number): StatusGlyphKind {
  const alert = count >= ALERT_FROM;
  if (alert && index === count - 1) return "alert";
  const levels = alert ? count - 1 : count;
  return SIGNALS[Math.floor((index * SIGNALS.length) / levels)] ?? "signal-high";
}

export function statusStyle(
  statuses: StatusStyles,
  resource: string,
  field: string,
  value: unknown,
): StatusStyle | undefined {
  const entries = statuses[`${resource}.${field}`];
  const style = entries?.[String(value)];
  if (entries === undefined || style === undefined) return undefined;
  if (!ORDINAL_FIELD.test(field) || ORDINAL_GLYPHS.has(style.glyph)) return style;
  const keys = Object.keys(entries);
  return { ...style, glyph: levelGlyph(keys.indexOf(String(value)), keys.length) };
}
