import type { Admin } from "@admigo/core";
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import type { ComponentType, ReactElement, ReactNode } from "react";
import { useMemo, useRef } from "react";
import type { AuthMechanism } from "@/shared/auth";
import type {
  BoardColumnSettings,
  BrandMark,
  CardSettings,
  CutoffSettings,
  DashboardSettings,
  FieldKind,
  HomeLink,
  NotFoundSettings,
  DocumentSettings,
  FaviconProvider,
  FieldSettings,
  FormSettings,
  PickSettings,
  MetricPolarity,
  RecordSections,
  ListSettings,
  ListArchetype,
  RecordSettings,
  RecordShape,
  ScopeSetting,
  MetricsSettings,
  BannerSettings,
  ThreadsSettings,
  NavBadgeSource,
  NavigationGroup,
  ResourceIconName,
  StatusGlyphKind,
  StatusHue,
} from "@/shared/config";
import type { FormatSetting, I18nConfig } from "@/shared/i18n";
import type { Tenant } from "@/shared/tenancy";
import type { AdmigoLayoutProps } from "@/widgets/app-shell";
import { withDocumentPages } from "./document-pages";
import { useSettingsWarnings } from "./settings-warnings";
import { FatalBoundary } from "./providers/fatal-boundary";
import { Providers } from "./providers/providers";
import { AppRouter } from "./router/router";
import type { HistoryMode } from "./router/router";

export interface AdmigoStatusStyle {
  readonly glyph: StatusGlyphKind;
  readonly hue: StatusHue;
}

export interface AdmigoPage {
  readonly path: `/${string}`;
  readonly element: ReactNode;
  readonly label?: string;
  readonly icon?: ReactNode;
  readonly roles?: readonly string[];
}

export interface AdmigoAppProps {
  readonly admin: Admin;
  readonly pages?: readonly AdmigoPage[];
  readonly basePath?: string;
  readonly history?: HistoryMode;
  readonly redirects?: Readonly<Record<`/${string}`, `/${string}`>>;
  readonly embedded?: boolean;
  readonly brand?: {
    readonly name: string;
    readonly logoUrl?: string;
    readonly caption?: string;
    readonly href?: string;
  };
  readonly notFound?: NotFoundSettings;
  readonly colorScheme?: "switch" | "light" | "dark" | "system";
  readonly layout?: ComponentType<AdmigoLayoutProps>;
  readonly display?: {
    readonly statuses?: Readonly<Record<string, Readonly<Record<string, AdmigoStatusStyle>>>>;
    readonly marks?: Readonly<Record<string, Readonly<Record<string, BrandMark>>>>;
    readonly avatars?: { readonly fallback?: "initials" | "illustration" | "icon" };
    readonly attention?: Readonly<Record<string, string>>;
    readonly board?: Readonly<
      Record<string, string | { readonly field?: string; readonly columns?: BoardColumnSettings }>
    >;
    readonly remember?: boolean | Readonly<Record<string, boolean>>;
    readonly cutoff?: Readonly<Record<string, CutoffSettings>>;
    readonly tabs?: Readonly<Record<string, readonly string[]>>;
    readonly rows?: Readonly<
      Record<string, { readonly children: string; readonly resource?: string }>
    >;
    readonly views?: Readonly<Record<string, ListArchetype>>;
    readonly scopes?: Readonly<Record<string, ScopeSetting>>;
    readonly slugs?: Readonly<Record<string, string>>;
    readonly records?: Readonly<Record<string, RecordShape | RecordSettings>>;
    readonly icons?: Readonly<Record<string, ResourceIconName | ReactElement>>;
    readonly navigation?: readonly NavigationGroup[];
    readonly unlisted?: readonly string[];
    readonly badges?: readonly NavBadgeSource[];
    readonly ranges?: Readonly<Record<string, readonly (readonly [string, string])[]>>;
    readonly fields?: FieldSettings;
    readonly favicons?: FaviconProvider | false;
    readonly documents?: DocumentSettings;
    readonly sections?: Readonly<Record<string, RecordSections>>;
    readonly lists?: Readonly<Record<string, ListSettings>>;
    readonly cards?: Readonly<Record<string, CardSettings>>;
    readonly forms?: Readonly<Record<string, FormSettings>>;
    readonly picks?: PickSettings;
    readonly polarity?: Readonly<Record<string, MetricPolarity>>;
    readonly metrics?: MetricsSettings;
    readonly banners?: BannerSettings;
    readonly threads?: ThreadsSettings;
  };
  readonly kinds?: readonly FieldKind[];
  readonly branding?: { readonly attribution?: boolean };
  readonly document?: {
    readonly separator?: string;
    readonly suffix?: boolean;
    readonly favicon?: string;
    readonly template?: string;
    readonly rootCrumb?: boolean;
    readonly crumbCount?: boolean;
  };
  readonly i18n?: I18nConfig;
  readonly format?: FormatSetting;
  readonly dashboard?: DashboardSettings | false;
  readonly home?:
    | ComponentType
    | {
        readonly component?: ComponentType;
        readonly label?: string;
        readonly icon?: ReactNode;
      };
  readonly auth?: AuthMechanism;
  readonly signIn?: ComponentType;
  readonly tenant?: Tenant;
  readonly translations?: {
    readonly machine?: (request: {
      readonly text: string;
      readonly from: string;
      readonly to: string;
      readonly field: string;
      readonly resource?: string;
      readonly signal: AbortSignal;
    }) => Promise<string>;
  };
}

const NO_STATUSES = {};

type BoardDisplay = NonNullable<NonNullable<AdmigoAppProps["display"]>["board"]>;

function boardFieldsOf(
  board: BoardDisplay | undefined,
): Readonly<Record<string, string>> | undefined {
  if (board === undefined) return undefined;
  return Object.fromEntries(
    Object.entries(board).flatMap(([name, entry]) => {
      const field = typeof entry === "string" ? entry : entry.field;
      return field === undefined ? [] : [[name, field]];
    }),
  );
}

function boardColumnsOf(
  board: BoardDisplay | undefined,
): Readonly<Record<string, BoardColumnSettings>> | undefined {
  if (board === undefined) return undefined;
  return Object.fromEntries(
    Object.entries(board).flatMap(([name, entry]) =>
      typeof entry === "string" || entry.columns === undefined ? [] : [[name, entry.columns]],
    ),
  );
}
type HomeSetting = NonNullable<AdmigoAppProps["home"]>;

function isComponent(home: HomeSetting): home is ComponentType {
  return typeof home === "function" || "$$typeof" in home;
}

function homeParts(home: AdmigoAppProps["home"]): {
  readonly home: ComponentType | undefined;
  readonly homeLink: HomeLink | undefined;
} {
  if (home === undefined || isComponent(home)) return { home, homeLink: undefined };
  return {
    home: home.component,
    homeLink: {
      ...(home.label === undefined ? {} : { label: home.label }),
      ...(home.icon === undefined ? {} : { icon: home.icon }),
    },
  };
}

const PAGE_ROOT = "admigo min-h-dvh";
const EMBEDDED_ROOT =
  "admigo relative h-full overflow-hidden bg-background outline-none [contain:layout] [container-type:size]";

export function AdmigoApp(props: AdmigoAppProps): ReactElement {
  const { admin, auth, basePath, brand, branding, dashboard, display, i18n } = props;
  const { home, homeLink } = useMemo(() => homeParts(props.home), [props.home]);
  const { tenant } = props;
  useSettingsWarnings(admin, display);
  const pages = useMemo(() => withDocumentPages(admin, props.pages), [admin, props.pages]);
  const machine = props.translations?.machine;
  const page = props.document;
  const embedded = props.embedded ?? false;
  const root = useRef<HTMLDivElement>(null);
  const hotkeys = useMemo(() => (embedded ? { hotkey: { target: root } } : {}), [embedded]);
  const settings = useMemo(
    () => ({
      brand,
      title: page,
      statuses: display?.statuses ?? NO_STATUSES,
      marks: display?.marks,
      attribution: branding?.attribution,
      attention: display?.attention,
      boards: boardFieldsOf(display?.board),
      boardColumns: boardColumnsOf(display?.board),
      remember: display?.remember,
      cutoffs: display?.cutoff,
      rows: display?.rows,
      tabs: display?.tabs,
      views: display?.views,
      scopes: display?.scopes,
      records: display?.records,
      icons: display?.icons,
      navigation: display?.navigation,
      unlisted: display?.unlisted,
      pages,
      badges: display?.badges,
      ranges: display?.ranges,
      fields: display?.fields,
      documents: display?.documents,
      sections: display?.sections,
      lists: display?.lists,
      cards: display?.cards,
      forms: display?.forms,
      picks: display?.picks,
      polarity: display?.polarity,
      kinds: props.kinds,
      metrics: display?.metrics,
      banners: display?.banners,
      threads: display?.threads,
      favicons: display?.favicons,
      dashboard,
      home,
      homeLink,
      notFound: props.notFound,
      translate: machine,
      signIn: props.signIn,
      embedded,
    }),
    [
      brand,
      page,
      display?.statuses,
      display?.marks,
      branding?.attribution,
      display?.attention,
      display?.board,
      display?.remember,
      display?.cutoff,
      display?.rows,
      display?.tabs,
      display?.views,
      display?.scopes,
      display?.records,
      display?.icons,
      display?.navigation,
      display?.unlisted,
      pages,
      display?.badges,
      display?.ranges,
      display?.fields,
      display?.documents,
      display?.sections,
      display?.lists,
      display?.cards,
      display?.forms,
      display?.picks,
      display?.polarity,
      props.kinds,
      display?.metrics,
      display?.banners,
      display?.threads,
      display?.favicons,
      dashboard,
      home,
      homeLink,
      props.notFound,
      machine,
      props.signIn,
      embedded,
    ],
  );

  return (
    <div
      ref={root}
      className={embedded ? EMBEDDED_ROOT : PAGE_ROOT}
      data-embedded={embedded ? "" : undefined}
      tabIndex={embedded ? -1 : undefined}
    >
      <FatalBoundary>
        <HotkeysProvider defaultOptions={hotkeys}>
          <Providers
            admin={admin}
            i18n={i18n}
            format={props.format}
            colorScheme={props.colorScheme}
            avatars={display?.avatars?.fallback}
            settings={settings}
            auth={auth}
            tenant={tenant}
          >
            <AppRouter
              admin={admin}
              basePath={basePath}
              history={props.history}
              layout={props.layout}
              pages={pages}
              slugs={display?.slugs}
              redirects={props.redirects}
            />
          </Providers>
        </HotkeysProvider>
      </FatalBoundary>
    </div>
  );
}
