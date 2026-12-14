export { AdmigoApp } from "./admigo-app";
export type { AdmigoAppProps, AdmigoPage } from "./admigo-app";
export { createAuth } from "@/shared/auth";
export type { AuthChoice, AuthConfig, AuthMechanism, AuthUser, SignInOption } from "@/shared/auth";
export { SignInHeading, SignInMethods, SignInPanel, useSignIn } from "@/features/sign-in";
export type {
  SignInFailure,
  SignInHeadingProps,
  SignInMethodsProps,
  SignInPanelProps,
  SignInPasswordValues,
  SignInProviderButtonProps,
  SignInState,
} from "@/features/sign-in";
export { formatIssue, useAppFormat as useFormat, useUiLocale } from "@/shared/i18n";
export type { AppFormat, UiLocale } from "@/shared/i18n";
export { defineKind } from "@/shared/config";
export type {
  FaviconProvider,
  FieldDisplay,
  FieldKind,
  SiteSetting,
  ItemTemplate,
  ItemTemplatePart,
  ObjectListItem,
  ObjectListVariant,
  FieldSettings,
  FormPreview,
  FormSettings,
  FormValues,
  KindContext,
  KindDefinition,
  KindFilterOp,
  KindFilterProps,
  KindFormat,
  KindInputProps,
  KindOption,
  KindValueProps,
  RecordFieldSectionContext,
  RecordSectionContext,
  RecordSections,
  ListSectionContext,
  ListSettings,
  CardParts,
  CardSettings,
  RecordHeaderItem,
  RecordNumberSetting,
  RecordSectionSlot,
  RecordPeekContentProps,
  RecordSettings,
  RecordTabSetting,
  RelatedCount,
  RowTone,
  RowToneRule,
  ThreadBadge,
  ThreadSettings,
  ThreadsSettings,
} from "@/shared/config";
export { SignInScreen } from "@/pages/sign-in";
export type { SignInImage, SignInScreenOptions, SignInScreenProps } from "@/pages/sign-in";
export { ProviderMark as SignInProviderMark } from "@/shared/ui/brand";
export type { ProviderMarkProps as SignInProviderMarkProps } from "@/shared/ui/brand";
export { createTenant } from "@/shared/tenancy";
export type { Tenant, TenantConfig } from "@/shared/tenancy";
export type { AdmigoMessages } from "@/shared/i18n";
export { ThemeSwitch } from "@/features/switch-appearance";
export {
  AccountMenu,
  AdmigoBadge,
  Crumbs,
  Header,
  HeaderActions,
  HeaderTools,
  IconRail,
  Main,
  Navigation,
  NavMenus,
  NavTrigger,
  SearchButton,
  SectionPanel,
  Shell,
  ShortcutsButton,
  Sidebar,
  TopBar,
  useNavigation,
  useShell,
  useTheme,
  useWorkspace,
  WorkspaceSwitcher,
} from "@/widgets/app-shell";
export { useRouteParams } from "./router/route-params";
export { useSearchState } from "./router/search-state";
export { usePageCrumbs, usePageTitle } from "@/widgets/app-shell";
export { FieldValue, useNavigateTo, useRecordHref } from "@/entities/resource";
export type { FieldValueProps } from "@/entities/resource";
export type { RecordHref, RecordHrefOptions } from "@/entities/resource";
export type { PageCrumb } from "@/widgets/app-shell";
export { useEndpoint } from "@/shared/api";
export { ActionButton, ActionFeedback, useAction } from "@/features/edit-record";
export type {
  ActionButtonProps,
  ActionConfirm,
  ActionFeedbackProps,
  ActionFinished,
  ActionInput,
  ActionOptions,
  ActionState,
} from "@/features/edit-record";
export { useRecordPeek } from "@/features/peek-record";
export type { RecordPeekControls } from "@/features/peek-record";
export { pageToast as toast } from "@/shared/lib";
export type { ToastOptions } from "@/shared/lib";
export { EmptyState, ErrorState } from "@/shared/ui/states";
export type { EmptyStateProps, ErrorStateProps } from "@/shared/ui/states";
export type { CreateFormContext } from "@/shared/config";
export {
  Button,
  Callout,
  ChangedNotice,
  CopyButton,
  Dialog,
  Disclosure,
  Facts,
  FieldChecklist,
  FormRow,
  Hint,
  ItemList,
  JsonViewer,
  Kbd,
  Markdown,
  Preformatted,
  SegmentedControl,
  SelectList,
  Stack,
  Status,
  Tabs,
  Text,
  useChangedSince,
} from "@/shared/ui/blocks";
export { Progress } from "@/shared/ui/data";
export { EntityMark, messagePlan, ObjectList, SiteIcon, Thread } from "@/entities/resource";
export type {
  EntityMarkProps,
  ObjectListProps,
  SiteIconProps,
  ThreadPlan,
  ThreadProps,
} from "@/entities/resource";
export type { ProgressProps } from "@/shared/ui/data";
export { SignedImage } from "@/shared/ui/media";
export type { SignedImageProps } from "@/shared/ui/media";
export type {
  ButtonProps,
  CalloutProps,
  CalloutTone,
  ChangedGuard,
  ChecklistOption,
  ChangedNoticeProps,
  CopyButtonProps,
  DialogProps,
  FactItem,
  FactsProps,
  FieldChecklistProps,
  FormRowProps,
  HintProps,
  ItemListItem,
  ItemListProps,
  JsonViewerProps,
  KbdProps,
  MarkdownProps,
  DisclosureProps,
  PreformattedProps,
  SegmentedControlProps,
  SegmentedOption,
  SelectListItem,
  SelectListProps,
  StackProps,
  StatusProps,
  StatusTone,
  TabItem,
  TabsProps,
  TextProps,
  TextTone,
} from "@/shared/ui/blocks";
export type { EndpointOptions, EndpointPage, EndpointPaging, EndpointState } from "@/shared/api";
export { RefreshButton, RefreshNotice, useAutoRefresh } from "@/features/auto-refresh";
export { useShortcut } from "@/shared/lib";
export type { ShortcutOptions } from "@/shared/lib";
export type { AutoRefresh, RefreshButtonProps, RefreshNoticeProps } from "@/features/auto-refresh";
export type {
  AccountMenuItem,
  AccountMenuProps,
  AdmigoBadgeProps,
  AdmigoLayoutProps,
  HeaderProps,
  IconRailProps,
  MainProps,
  NavigationLink,
  NavigationProps,
  NavigationSection,
  SectionPanelProps,
  ShellControls,
  ShellProps,
  SidebarProps,
  ThemeControls,
  TopBarProps,
  WorkspaceControls,
  WorkspaceSwitcherProps,
} from "@/widgets/app-shell";
export type { ListArchetype, RecordShape, ScopeSetting } from "@/shared/config";
export { TableView } from "@/widgets/resource-table";
export type { TableViewProps } from "@/widgets/resource-table";
export { RecordLayout } from "@/pages/record";
export type { RecordLayoutProps } from "@/pages/record";
export {
  ChartView,
  DirectoryView,
  FeedView,
  GalleryView,
  LookupView,
  MapView,
  ScheduleView,
  SettingsView,
  useResourceView,
} from "@/widgets/resource-views";
export type {
  ChartViewProps,
  DirectoryViewProps,
  FeedItemSlot,
  FeedViewProps,
  GalleryCardSlot,
  GalleryViewProps,
  LookupViewProps,
  MapViewProps,
  RecordSlot,
  ResourceViewProps,
  ResourceViewState,
  ScheduleViewProps,
  SettingsViewProps,
} from "@/widgets/resource-views";
export {
  Breakdown,
  Chart,
  Dashboard,
  DashboardRow,
  DataTable,
  Funnel,
  Leaderboard,
  Metric,
  ListBanner,
  MetricsBand,
  Queues,
  RecordList,
  Sparkline,
  StatusBoard,
  StatusSection,
  useAggregate,
  useListMeta,
  useMetric,
  usePeriod,
  Workload,
} from "@/widgets/insights";
export type {
  AggregateState,
  BreakdownItem,
  BreakdownProps,
  BreakdownResourceProps,
  BreakdownValueProps,
  CellFormat,
  CellStatus,
  CellTones,
  ChartProps,
  DashboardPeriod,
  DashboardProps,
  DashboardRowProps,
  DataTableColumn,
  DataTableProps,
  FunnelProps,
  FunnelResourceProps,
  FunnelValueProps,
  FunnelValueStep,
  LeaderboardItem,
  LeaderboardProps,
  LeaderboardResourceProps,
  LeaderboardValueProps,
  ListBannerProps,
  ListMetaState,
  MetricProps,
  MetricResourceProps,
  MetricState,
  MetricDelta,
  MetricThresholds,
  MetricTone,
  MetricValueProps,
  MetricsBandProps,
  StatusBoardProps,
  StatusSectionProps,
  PeriodCompare,
  PeriodPreset,
  PeriodRange,
  PeriodRangeCaption,
  PeriodRangeCopy,
  PeriodState,
  QueueKind,
  QueueOverflow,
  QueueText,
  QueuesProps,
  RecordListColumn,
  RecordListProps,
  SparklineProps,
  WorkloadProps,
} from "@/widgets/insights";
export { useCurrentUser } from "@/entities/session";
export {
  KeyNumbers,
  LifecycleTimeline,
  OperationSection,
  RelatedCounts,
} from "@/widgets/record-view";
export type {
  KeyNumbersProps,
  LifecycleTimelineProps,
  OperationSectionProps,
  RelatedCountsProps,
} from "@/widgets/record-view";
export type { LifecycleTimelineSetting, OperationSectionSource } from "@/shared/config";
export type { BandMetric, ListBannerContent, ListBannerRule, ListMeta } from "@/shared/config";
export type { ChartPoint, ChartReference, ChartSeries } from "@/shared/ui/chart";
export type { DeltaFromZero, DeltaMode, MoneyScale, ValueFormat } from "@/shared/ui/blocks";
export { EndpointFilters, FormField } from "@/features/edit-record";
export type { EndpointFiltersProps } from "@/features/edit-record";
export type { FieldShape, FormFieldProps } from "@/features/edit-record";
export { ResourceForm } from "@/features/edit-record";
export type { ResourceFormProps } from "@/features/edit-record";
export type { FieldChange } from "@/shared/config";
export { OperationForm } from "@/features/edit-record";
export type { OperationFormProps } from "@/features/edit-record";
export { SettingsDocument } from "@/widgets/settings-document";
export type { SettingsDocumentProps } from "@/widgets/settings-document";
