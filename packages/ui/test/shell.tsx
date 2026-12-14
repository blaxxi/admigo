import type { Admin } from "@admigo/core";
import type { ComponentProps, ComponentType } from "react";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import type { RequestHandler } from "msw";
import { beforeAll } from "vitest";
import { page } from "vitest/browser";
import type { ReactElement, ReactNode } from "react";
import { render } from "vitest-browser-react";
import { Providers } from "../src/app/providers/providers";
import { LayoutProvider } from "../src/app/router/layout";
import { createAdmigoRouter } from "../src/app/router/router";
import type { AdmigoLayoutProps } from "../src/widgets/app-shell";
import type { AuthMechanism } from "../src/shared/auth";
import type {
  BoardColumnSettings,
  CutoffSettings,
  DashboardSettings,
  FieldKind,
  FieldSettings,
  FormSettings,
  ListArchetype,
  MetricsSettings,
  BannerSettings,
  CardSettings,
  ThreadsSettings,
  NavBadgeSource,
  NavigationGroup,
  RecordSections,
  ListSettings,
  RecordSettings,
  RecordShape,
  ResourceIconName,
  ScopeSetting,
  StatusStyles,
} from "../src/shared/config";
import type { Tenant } from "../src/shared/tenancy";
import { createTestAdmin } from "./factories";
import { lumen } from "./msw/lumen";

export const DESKTOP = { width: 1280, height: 800 } as const;
export const BRAND = "Lumen Store";
const LEGACY_TABLES = [
  "products",
  "customers",
  "tags",
  "tasks",
  "projects",
  "comments",
  "activity_log",
  "memberships",
  "profiles",
  "labels",
  "monthly_usage",
  "organizations",
];

function tables(boards: Readonly<Record<string, string>> = {}): Record<string, ListArchetype> {
  return Object.fromEntries(
    LEGACY_TABLES.filter((name) => boards[name] === undefined).map((name) => [name, "table"]),
  );
}
const LISTABLE = ["api-keys", "categories", "customers", "orders", "products", "tags"];

beforeAll(async () => {
  await Promise.all([
    import("../src/features/search-global"),
    document.fonts.load('400 13px "Golos Text Variable"'),
    document.fonts.load('500 13px "Golos Text Variable"'),
    document.fonts.load('400 12px "JetBrains Mono Variable"'),
  ]);
});

export function emptyLists(): RequestHandler[] {
  return LISTABLE.map((resource) => lumen.list(resource, []));
}

export interface ShellOptions {
  readonly handlers?: readonly RequestHandler[];
  readonly admin?: Admin;
  readonly statuses?: StatusStyles;
  readonly attribution?: boolean;
  readonly auth?: AuthMechanism;
  readonly viewport?: { readonly width: number; readonly height: number };
  readonly dashboard?: DashboardSettings | false;
  readonly basePath?: string;
  readonly tenant?: Tenant;
  readonly boards?: Readonly<Record<string, string>>;
  readonly layout?: ComponentType<AdmigoLayoutProps>;
  readonly views?: Readonly<Record<string, ListArchetype>>;
  readonly scopes?: Readonly<Record<string, ScopeSetting>>;
  readonly records?: Readonly<Record<string, RecordShape | RecordSettings>>;
  readonly title?: {
    readonly separator?: string;
    readonly template?: string;
    readonly rootCrumb?: boolean;
    readonly crumbCount?: boolean;
  };
  readonly pages?: readonly {
    readonly path: string;
    readonly element: ReactNode;
    readonly label?: string;
    readonly icon?: ReactNode;
  }[];
  readonly navigation?: readonly NavigationGroup[];
  readonly unlisted?: readonly string[];
  readonly icons?: Readonly<Record<string, ResourceIconName | ReactElement>>;
  readonly badges?: readonly NavBadgeSource[];
  readonly metrics?: MetricsSettings;
  readonly banners?: BannerSettings;
  readonly threads?: ThreadsSettings;
  readonly home?: ComponentType;
  readonly homeLink?: { readonly label?: string; readonly icon?: ReactNode };
  readonly brand?: { readonly name: string; readonly caption?: string; readonly href?: string };
  readonly notFound?: { readonly action?: { readonly label?: string; readonly href?: string } };
  readonly signIn?: ComponentType;
  readonly i18n?: ComponentProps<typeof Providers>["i18n"];
  readonly format?: ComponentProps<typeof Providers>["format"];
  readonly colorScheme?: ComponentProps<typeof Providers>["colorScheme"];
  readonly kinds?: readonly FieldKind[];
  readonly fields?: FieldSettings;
  readonly sections?: Readonly<Record<string, RecordSections>>;
  readonly lists?: Readonly<Record<string, ListSettings>>;
  readonly cards?: Readonly<Record<string, CardSettings>>;
  readonly forms?: Readonly<Record<string, FormSettings>>;
  readonly remember?: boolean | Readonly<Record<string, boolean>>;
  readonly boardColumns?: Readonly<Record<string, BoardColumnSettings>>;
  readonly cutoffs?: Readonly<Record<string, CutoffSettings>>;
  readonly tabs?: Readonly<Record<string, readonly string[]>>;
  readonly rows?: Readonly<
    Record<string, { readonly children: string; readonly resource?: string }>
  >;
}

export const SIGN_IN_TITLE = `Sign in to ${BRAND}`;

export interface Shell {
  readonly screen: Awaited<ReturnType<typeof render>>;
  readonly router: ReturnType<typeof createAdmigoRouter>;
}

export async function renderShell(path: string, options: ShellOptions = {}): Promise<Shell> {
  const viewport = options.viewport ?? DESKTOP;
  await page.viewport(viewport.width, viewport.height);
  const admin = options.admin ?? createTestAdmin([...(options.handlers ?? []), ...emptyLists()]);
  const router = createAdmigoRouter({
    admin,
    basePath: options.basePath,
    history: createMemoryHistory({ initialEntries: [path] }),
    pages: options.pages,
  });
  const screen = await render(
    <Providers
      admin={admin}
      settings={{
        brand: options.brand ?? { name: BRAND },
        statuses: options.statuses,
        attribution: options.attribution,
        dashboard: options.dashboard,
        boards: options.boards,
        views: options.views ?? tables(options.boards),
        scopes: options.scopes,
        ...(options.records === undefined ? {} : { records: options.records }),
        metrics: options.metrics,
        banners: options.banners,
        ...(options.threads === undefined ? {} : { threads: options.threads }),
        ...(options.pages === undefined ? {} : { pages: options.pages }),
        ...(options.navigation === undefined ? {} : { navigation: options.navigation }),
        ...(options.unlisted === undefined ? {} : { unlisted: options.unlisted }),
        ...(options.icons === undefined ? {} : { icons: options.icons }),
        ...(options.badges === undefined ? {} : { badges: options.badges }),
        home: options.home,
        ...(options.homeLink === undefined ? {} : { homeLink: options.homeLink }),
        ...(options.notFound === undefined ? {} : { notFound: options.notFound }),
        signIn: options.signIn,
        kinds: options.kinds,
        fields: options.fields,
        ...(options.sections === undefined ? {} : { sections: options.sections }),
        ...(options.lists === undefined ? {} : { lists: options.lists }),
        ...(options.cards === undefined ? {} : { cards: options.cards }),
        ...(options.forms === undefined ? {} : { forms: options.forms }),
        ...(options.remember === undefined ? {} : { remember: options.remember }),
        ...(options.boardColumns === undefined ? {} : { boardColumns: options.boardColumns }),
        ...(options.cutoffs === undefined ? {} : { cutoffs: options.cutoffs }),
        ...(options.rows === undefined ? {} : { rows: options.rows }),
        ...(options.tabs === undefined ? {} : { tabs: options.tabs }),
        ...(options.title === undefined ? {} : { title: options.title }),
      }}
      auth={options.auth}
      tenant={options.tenant}
      {...(options.colorScheme === undefined ? {} : { colorScheme: options.colorScheme })}
      i18n={options.i18n}
      format={options.format}
    >
      <LayoutProvider value={options.layout}>
        <RouterProvider router={router} />
      </LayoutProvider>
    </Providers>,
  );
  return { screen, router };
}
