import type { Admin } from "@admigo/core";
import { QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import type { ComponentType, ReactElement, ReactNode } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { useTranslation } from "react-i18next";
import { inferStatuses } from "@/entities/resource";
import { SessionProvider, useSession } from "@/entities/session";
import { TenantProvider } from "@/entities/tenant";
import {
  AdminProvider,
  createQueryClient,
  createSessionEvents,
  refreshSignedImages,
} from "@/shared/api";
import type { AuthMechanism } from "@/shared/auth";
import { composeKinds, ROUTE_PATHS, SettingsProvider } from "@/shared/config";
import type {
  BoardColumnSettings,
  BrandMarks,
  CutoffSettings,
  RowChildren,
  FieldKind,
  FaviconProvider,
  FieldSettings,
  FormSettings,
  PickSettings,
  MetricPolarity,
  DocumentSettings,
  RecordSections,
  ListSettings,
  CardSettings,
  DashboardSettings,
  ListArchetype,
  RecordSettings,
  RecordShape,
  ScopeSetting,
  MetricsSettings,
  BannerSettings,
  ThreadsSettings,
  NavBadgeSource,
  PageNav,
  MachineTranslate,
  HomeLink,
  NotFoundSettings,
  NavigationGroup,
  ResourceIconName,
  StatusStyles,
} from "@/shared/config";
import { AppearanceProvider, useColorScheme } from "@/shared/lib";
import type { ColorSchemeChoice } from "@/shared/lib";
import { LocaleProvider, useUiLocale } from "@/shared/i18n";
import type { FormatSetting, I18nConfig } from "@/shared/i18n";
import type { Tenant } from "@/shared/tenancy";
import { DingToaster, toast } from "@/shared/ui/ding";
import { AvatarFallbackProvider } from "@/shared/ui/identity";
import type { AvatarFallbackKind } from "@/shared/ui/identity";
import {
  RecordPreviewProvider,
  RelatedListProvider,
  SectionPreviewProvider,
} from "@/shared/ui/record-preview";
import type { RecordPreviewProps, RelatedListProps } from "@/shared/ui/record-preview";
import { TooltipProvider } from "@/shared/ui/shadcn";
import { RecordView, renderSectionPeek } from "@/widgets/record-view";
import { RelatedTable } from "@/widgets/resource-table";
import { useNavigate } from "@tanstack/react-router";
import { BUILT_IN_KINDS } from "../kinds";
import { MotionProvider } from "./motion";

function RecordPreview({ resource, id }: RecordPreviewProps): ReactElement {
  const navigate = useNavigate();
  return (
    <RecordView
      resource={resource}
      id={id}
      variant="peek"
      related={(relation, limit) => (
        <RelatedTable
          key={relation.name}
          parent={resource}
          parentId={id}
          relation={relation}
          limit={limit}
          onOpen={(child, target) =>
            void navigate({ to: ROUTE_PATHS.record, params: { resource: child, id: target } })
          }
        />
      )}
    />
  );
}

function recordPreview(props: RecordPreviewProps): ReactNode {
  return <RecordPreview {...props} />;
}

function RelatedList({ title, ...props }: RelatedListProps): ReactElement {
  const navigate = useNavigate();
  return (
    <RelatedTable
      {...props}
      {...(title === undefined ? {} : { title })}
      onOpen={(child, target) =>
        void navigate({ to: ROUTE_PATHS.record, params: { resource: child, id: target } })
      }
    />
  );
}

function relatedList(props: RelatedListProps): ReactNode {
  return <RelatedList {...props} />;
}

export interface ProvidersProps {
  readonly admin: Admin;
  readonly i18n?: I18nConfig;
  readonly format?: FormatSetting | undefined;
  readonly colorScheme?: ColorSchemeChoice;
  readonly avatars?: AvatarFallbackKind;
  readonly settings?: {
    readonly brand?: {
      readonly name: string;
      readonly logoUrl?: string;
      readonly caption?: string;
      readonly href?: string;
    };
    readonly notFound?: NotFoundSettings;
    readonly title?: {
      readonly separator?: string;
      readonly suffix?: boolean;
      readonly favicon?: string;
      readonly template?: string;
      readonly rootCrumb?: boolean;
      readonly crumbCount?: boolean;
    };
    readonly statuses?: StatusStyles;
    readonly marks?: BrandMarks;
    readonly attribution?: boolean;
    readonly attention?: Readonly<Record<string, string>>;
    readonly boards?: Readonly<Record<string, string>>;
    readonly remember?: boolean | Readonly<Record<string, boolean>>;
    readonly boardColumns?: Readonly<Record<string, BoardColumnSettings>>;
    readonly cutoffs?: Readonly<Record<string, CutoffSettings>>;
    readonly rows?: Readonly<Record<string, RowChildren>>;
    readonly tabs?: Readonly<Record<string, readonly string[]>>;
    readonly views?: Readonly<Record<string, ListArchetype>>;
    readonly scopes?: Readonly<Record<string, ScopeSetting>>;
    readonly records?: Readonly<Record<string, RecordShape | RecordSettings>>;
    readonly icons?: Readonly<Record<string, ResourceIconName | ReactElement>>;
    readonly navigation?: readonly NavigationGroup[];
    readonly unlisted?: readonly string[] | undefined;
    readonly pages?: readonly PageNav[] | undefined;
    readonly badges?: readonly NavBadgeSource[] | undefined;
    readonly ranges?: Readonly<Record<string, readonly (readonly [string, string])[]>>;
    readonly kinds?: readonly FieldKind[] | undefined;
    readonly fields?: FieldSettings | undefined;
    readonly favicons?: FaviconProvider | false | undefined;
    readonly documents?: DocumentSettings | undefined;
    readonly sections?: Readonly<Record<string, RecordSections>> | undefined;
    readonly lists?: Readonly<Record<string, ListSettings>> | undefined;
    readonly cards?: Readonly<Record<string, CardSettings>> | undefined;
    readonly forms?: Readonly<Record<string, FormSettings>> | undefined;
    readonly picks?: PickSettings | undefined;
    readonly polarity?: Readonly<Record<string, MetricPolarity>> | undefined;
    readonly dashboard?: DashboardSettings | false;
    readonly metrics?: MetricsSettings;
    readonly banners?: BannerSettings | undefined;
    readonly threads?: ThreadsSettings | undefined;
    readonly home?: ComponentType | undefined;
    readonly homeLink?: HomeLink | undefined;
    readonly translate?: MachineTranslate | undefined;
    readonly signIn?: ComponentType | undefined;
    readonly embedded?: boolean | undefined;
  };
  readonly auth?: AuthMechanism;
  readonly tenant?: Tenant;
  readonly children: ReactNode;
}

const DEFAULT_BRAND = { name: "Admigo" };
const TITLE_SEPARATOR = " · ";
const NO_STATUSES: StatusStyles = {};
const NO_MARKS: BrandMarks = {};
const NOTHING = {};
const NO_KINDS: readonly FieldKind[] = [];

const CSP_NONCE = 'meta[name="csp-nonce"]';

function readNonce(): string | undefined {
  return document.querySelector(CSP_NONCE)?.getAttribute("content") ?? undefined;
}

function SessionAdmin({
  admin,
  children,
}: {
  readonly admin: Admin;
  readonly children: ReactNode;
}): ReactElement {
  const { expire, inApp, user } = useSession();
  const role = user?.role;
  const scoped = useMemo(() => admin.as(role), [admin, role]);
  return (
    <AdminProvider admin={scoped} onUnauthorized={inApp ? expire : undefined}>
      {children}
    </AdminProvider>
  );
}

function DocumentLanguage({ embedded }: { readonly embedded: boolean }): null {
  const { locale } = useUiLocale();
  useEffect(() => {
    if (!embedded) document.documentElement.lang = locale;
  }, [embedded, locale]);
  return null;
}

function Toasts({ colorScheme }: { readonly colorScheme?: "light" | "dark" }): ReactElement {
  const { t } = useTranslation();
  const [nonce] = useState(readNonce);
  useEffect(() => {
    toast.configure({ sound: false });
  }, []);
  return (
    <DingToaster
      theme={colorScheme ?? "system"}
      nonce={nonce}
      labels={{
        region: t(($) => $.notifications.toaster.region),
        dismiss: t(($) => $.notifications.toaster.dismiss),
      }}
    />
  );
}

export function Providers({
  admin,
  i18n,
  format,
  colorScheme: scheme,
  avatars,
  settings,
  auth,
  tenant,
  children,
}: ProvidersProps): ReactElement {
  const colorScheme = useColorScheme(scheme ?? "switch");
  const resolvedSettings = useMemo(
    () => ({
      brand: settings?.brand ?? DEFAULT_BRAND,
      title: {
        separator: settings?.title?.separator ?? TITLE_SEPARATOR,
        suffix: settings?.title?.suffix ?? false,
        favicon: settings?.title?.favicon ?? settings?.brand?.logoUrl,
        ...(settings?.title?.template === undefined ? {} : { template: settings.title.template }),
        ...(settings?.title?.rootCrumb === undefined
          ? {}
          : { rootCrumb: settings.title.rootCrumb }),
        ...(settings?.title?.crumbCount === undefined
          ? {}
          : { crumbCount: settings.title.crumbCount }),
      },
      statuses: inferStatuses(
        admin.resources.map((resource) => resource.def),
        settings?.statuses ?? NO_STATUSES,
      ),
      marks: settings?.marks ?? NO_MARKS,
      attribution: settings?.attribution ?? true,
      attention: settings?.attention ?? NOTHING,
      boards: settings?.boards ?? NOTHING,
      ...(settings?.remember === undefined ? {} : { remember: settings.remember }),
      ...(settings?.boardColumns === undefined ? {} : { boardColumns: settings.boardColumns }),
      ...(settings?.cutoffs === undefined ? {} : { cutoffs: settings.cutoffs }),
      ...(settings?.rows === undefined ? {} : { rows: settings.rows }),
      ...(settings?.tabs === undefined ? {} : { tabs: settings.tabs }),
      icons: settings?.icons ?? NOTHING,
      ...(settings?.navigation === undefined ? {} : { navigation: settings.navigation }),
      ...(settings?.unlisted === undefined ? {} : { unlisted: settings.unlisted }),
      ...(settings?.pages === undefined ? {} : { pages: settings.pages }),
      ...(settings?.badges === undefined ? {} : { badges: settings.badges }),
      ...(settings?.ranges === undefined ? {} : { ranges: settings.ranges }),
      ...(settings?.views === undefined ? {} : { views: settings.views }),
      ...(settings?.scopes === undefined ? {} : { scopes: settings.scopes }),
      ...(settings?.records === undefined ? {} : { records: settings.records }),
      kinds: composeKinds(settings?.kinds ?? NO_KINDS, BUILT_IN_KINDS),
      ...(settings?.fields === undefined ? {} : { fields: settings.fields }),
      ...(settings?.documents === undefined ? {} : { documents: settings.documents }),
      ...(settings?.sections === undefined ? {} : { sections: settings.sections }),
      ...(settings?.lists === undefined ? {} : { lists: settings.lists }),
      ...(settings?.cards === undefined ? {} : { cards: settings.cards }),
      ...(settings?.forms === undefined ? {} : { forms: settings.forms }),
      ...(settings?.picks === undefined ? {} : { picks: settings.picks }),
      ...(settings?.polarity === undefined ? {} : { polarity: settings.polarity }),
      dashboard: settings?.dashboard,
      ...(settings?.metrics === undefined ? {} : { metrics: settings.metrics }),
      ...(settings?.banners === undefined ? {} : { banners: settings.banners }),
      ...(settings?.threads === undefined ? {} : { threads: settings.threads }),
      ...(settings?.favicons === undefined ? {} : { favicons: settings.favicons }),
      ...(settings?.home === undefined ? {} : { home: settings.home }),
      ...(settings?.homeLink === undefined ? {} : { homeLink: settings.homeLink }),
      ...(settings?.notFound === undefined ? {} : { notFound: settings.notFound }),
      ...(settings?.translate === undefined ? {} : { translate: settings.translate }),
      ...(settings?.signIn === undefined ? {} : { signIn: settings.signIn }),
      embedded: settings?.embedded ?? false,
    }),
    [admin, settings],
  );
  const [session] = useState(createSessionEvents);
  const [queryClient] = useState(() => createQueryClient({ onUnauthorized: session.unauthorized }));

  useEffect(() => refreshSignedImages(queryClient), [queryClient]);

  return (
    <LocaleProvider config={i18n} format={format}>
      <DocumentLanguage embedded={settings?.embedded ?? false} />
      <QueryClientProvider client={queryClient}>
        <SessionProvider auth={auth} events={session}>
          <SessionAdmin admin={admin}>
            <MotionProvider>
              <TooltipProvider delay={500}>
                <SettingsProvider value={resolvedSettings}>
                  <TenantProvider tenant={tenant}>
                    <AvatarFallbackProvider value={avatars ?? "initials"}>
                      <AppearanceProvider value={colorScheme}>
                        <RecordPreviewProvider value={recordPreview}>
                          <SectionPreviewProvider value={renderSectionPeek}>
                            <RelatedListProvider value={relatedList}>
                              {children}
                            </RelatedListProvider>
                          </SectionPreviewProvider>
                        </RecordPreviewProvider>
                      </AppearanceProvider>
                    </AvatarFallbackProvider>
                  </TenantProvider>
                </SettingsProvider>
                <ErrorBoundary fallback={null}>
                  <Toasts colorScheme={colorScheme.resolved} />
                </ErrorBoundary>
              </TooltipProvider>
            </MotionProvider>
          </SessionAdmin>
        </SessionProvider>
      </QueryClientProvider>
    </LocaleProvider>
  );
}
