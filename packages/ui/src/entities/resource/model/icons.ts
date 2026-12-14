import type { ResourceDef } from "@admigo/core";
import {
  Activity01Icon,
  Album02Icon,
  BlockedIcon,
  BrickWallShieldIcon,
  ColorsIcon,
  CpuIcon,
  GlobalIcon,
  Image02Icon,
  NetworkIcon,
  PaintBoardIcon,
  Router01Icon,
  SecurityLockIcon,
  ServerStack02Icon,
  Shield01Icon,
  ActivityIcon,
  Alert01Icon,
  AlertDiamondIcon,
  Analytics01Icon,
  Award01Icon,
  BookOpen01Icon,
  Briefcase01Icon,
  BubbleChatIcon,
  Building03Icon,
  Building06Icon,
  Calendar03Icon,
  Car01Icon,
  ChartLineData01Icon,
  CheckmarkCircle02Icon,
  CheckListIcon,
  Coins01Icon,
  Comment01Icon,
  Contact01Icon,
  CreditCardIcon,
  CubeIcon,
  CustomerSupportIcon,
  DashboardSquare01Icon,
  Database01Icon,
  DeliveryTruck01Icon,
  File01Icon,
  FileAttachmentIcon,
  Flag01Icon,
  Folder01Icon,
  Folder02Icon,
  FolderLibraryIcon,
  Globe02Icon,
  GridIcon,
  IdIcon,
  Image01Icon,
  Invoice01Icon,
  Key01Icon,
  Layers01Icon,
  Layout01Icon,
  Link01Icon,
  Location01Icon,
  LockKeyIcon,
  MailAdd01Icon,
  MapsIcon,
  Message01Icon,
  Navigation03Icon,
  Note01Icon,
  Notification01Icon,
  PackageIcon,
  PieChartIcon,
  PinIcon,
  ReceiptDollarIcon,
  Route01Icon,
  RouteIcon,
  ServerStack01Icon,
  ShoppingBag01Icon,
  ShoppingCart01Icon,
  StarIcon,
  SteeringIcon,
  Store01Icon,
  Tag01Icon,
  Target01Icon,
  Task01Icon,
  TaskDone01Icon,
  TimeScheduleIcon,
  UserAccountIcon,
  UserAdd01Icon,
  UserGroupIcon,
  UserIcon,
  UserMultipleIcon,
  UserStar01Icon,
  Wallet01Icon,
  Wrench01Icon,
} from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";
import { RESOURCE_ICON_NAMES } from "@/shared/config";
import type { ResourceIconName } from "@/shared/config";
import { isPerson } from "./presentation";

interface Concept {
  readonly words: RegExp;
  readonly icons: readonly IconSvgElement[];
}

const RESOURCE_ICONS = {
  invitation: { words: /^invit/, icons: [MailAdd01Icon, UserAdd01Icon] },
  member: {
    words: /^(member|seat|staff|employee|collaborator)/,
    icons: [UserGroupIcon, UserMultipleIcon],
  },
  people: {
    words: /^(people|person|user|profile|account|contact)/,
    icons: [UserAccountIcon, UserIcon, Contact01Icon],
  },
  customer: {
    words: /^(customer|client|buyer|patient|student|subscriber)/,
    icons: [UserStar01Icon, CustomerSupportIcon],
  },
  driver: { words: /^(driver|courier|operator|rider)/, icons: [SteeringIcon, IdIcon] },
  task: {
    words: /^(task|todo|ticket|issue|story|chore)/,
    icons: [TaskDone01Icon, CheckListIcon, Task01Icon],
  },
  project: {
    words: /^(project|initiative|programme|program|epic)/,
    icons: [Briefcase01Icon, FolderLibraryIcon],
  },
  comment: {
    words: /^(comment|message|note|repl|chat|discussion|feedback)/,
    icons: [Comment01Icon, Message01Icon, BubbleChatIcon],
  },
  activity: {
    words: /^(activit|event|log|audit|histor|timeline|change)/,
    icons: [Activity01Icon, TimeScheduleIcon, ActivityIcon],
  },
  organization: {
    words: /^(organi[sz]ation|org$|orgs$|team|tenant|compan|workspace|department)/,
    icons: [Building03Icon, Building06Icon],
  },
  plan: {
    words: /^(plan|subscription|billing|tier|licen[cs]e|pricing)/,
    icons: [CreditCardIcon, Wallet01Icon],
  },
  usage: {
    words: /^(usage|metric|stat|analytic|report|telemetr|measure|kpi)/,
    icons: [ChartLineData01Icon, Analytics01Icon, PieChartIcon],
  },
  order: {
    words: /^(order|purchase|sale|checkout|cart)/,
    icons: [ShoppingBag01Icon, ShoppingCart01Icon],
  },
  product: {
    words: /^(product|item|sku|stock|inventor|catalog|good|merchandise)/,
    icons: [PackageIcon, CubeIcon],
  },
  category: {
    words: /^(categor|folder|collection|group|section|genre)/,
    icons: [Folder01Icon, Folder02Icon],
  },
  payment: {
    words: /^(invoice|payment|refund|transaction|bill|receipt|charge|payout)/,
    icons: [Invoice01Icon, ReceiptDollarIcon, Coins01Icon],
  },
  tag: { words: /^(tag|label|badge|flag)/, icons: [Tag01Icon, Flag01Icon] },
  key: {
    words: /^(key|token|secret|credential|api|password)/,
    icons: [Key01Icon, LockKeyIcon],
  },
  image: {
    words: /^(image|photo|picture|galler|thumbnail|screenshot)/,
    icons: [Image01Icon, Album02Icon, Image02Icon],
  },
  color: {
    words: /^(colou?r|palette|paint|swatch|hue|shade)/,
    icons: [PaintBoardIcon, ColorsIcon],
  },
  network: {
    words: /^(prox|network|gateway|vpn|dns|host|domain|ip$|ips$)/,
    icons: [Router01Icon, NetworkIcon, GlobalIcon],
  },
  server: {
    words: /^(server|process|daemon|instance|machine|cluster|crawler|scraper)/,
    icons: [ServerStack02Icon, CpuIcon],
  },
  security: {
    words:
      /^(quarantin|secur|firewall|block|ban$|bans$|moderat|abuse|fraud|spam|shield|held$|hold|irrelevan|reject|suspen|den[iy]|blacklist)/,
    icons: [Shield01Icon, SecurityLockIcon, BlockedIcon, BrickWallShieldIcon],
  },
  file: {
    words: /^(file|document|attachment|upload|media|image|photo|asset)/,
    icons: [File01Icon, FileAttachmentIcon, Image01Icon],
  },
  job: { words: /^(job|queue|worker|cron|run|export|import)/, icons: [ServerStack01Icon] },
  vehicle: { words: /^(vehicle|car|fleet|truck|van|bus)/, icons: [Car01Icon] },
  shipment: {
    words: /^(shipment|deliver|parcel|consignment|freight)/,
    icons: [DeliveryTruck01Icon],
  },
  trip: { words: /^(trip|journey|ride|travel)/, icons: [Navigation03Icon] },
  route: { words: /^(route|path|lane|itinerar)/, icons: [RouteIcon, Route01Icon] },
  stop: {
    words: /^(stop|waypoint|location|address|place|site|point)/,
    icons: [Location01Icon, PinIcon],
  },
  depot: {
    words: /^(depot|warehouse|store|shop|branch|hub|facilit)/,
    icons: [Store01Icon, Building06Icon],
  },
  region: {
    words: /^(region|area|zone|countr|territor|cit|district)/,
    icons: [MapsIcon, Globe02Icon],
  },
  incident: {
    words: /^(incident|alert|alarm|problem|outage|warning)/,
    icons: [Alert01Icon, AlertDiamondIcon],
  },
  maintenance: { words: /^(maintenance|repair|service|inspection)/, icons: [Wrench01Icon] },
  notification: { words: /^(notification|announcement|reminder)/, icons: [Notification01Icon] },
  calendar: {
    words: /^(calendar|booking|appointment|reservation|shift|schedule)/,
    icons: [Calendar03Icon],
  },
  approval: {
    words: /^(approv|accept|sign_?off)/,
    icons: [CheckmarkCircle02Icon],
  },
} as const satisfies Readonly<Record<ResourceIconName, Concept>>;

const CONCEPTS: readonly Concept[] = RESOURCE_ICON_NAMES.map((name) => RESOURCE_ICONS[name]);

const PEOPLE: readonly IconSvgElement[] = [UserMultipleIcon, UserIcon, Contact01Icon];
const SPARE: readonly IconSvgElement[] = [
  Database01Icon,
  Layers01Icon,
  GridIcon,
  Note01Icon,
  BookOpen01Icon,
  CubeIcon,
  Target01Icon,
  StarIcon,
  Award01Icon,
  Link01Icon,
  Layout01Icon,
  DashboardSquare01Icon,
];

function split(text: string): string[] {
  return text
    .replaceAll(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((word) => word !== "");
}

function words(def: ResourceDef): readonly string[] {
  const last = split(def.name).at(-1);
  const all = split(`${def.name} ${def.label}`);
  return last === undefined ? all : [last, ...all.filter((word) => word !== last)];
}

export function resourceConcepts(def: ResourceDef): readonly ResourceIconName[] {
  return words(def).flatMap((word) =>
    RESOURCE_ICON_NAMES.filter((name) => RESOURCE_ICONS[name].words.test(word)),
  );
}

interface Choices {
  readonly meaningful: readonly IconSvgElement[];
  readonly spare: readonly IconSvgElement[];
}

function preferred(def: ResourceDef, override: ResourceIconName | undefined): Choices {
  const found = words(def).flatMap((word) =>
    CONCEPTS.filter((concept) => concept.words.test(word)).flatMap((concept) => concept.icons),
  );
  const meaningful = [...(override === undefined ? [] : RESOURCE_ICONS[override].icons), ...found];
  const person = meaningful.length === 0 && isPerson(def);
  return { meaningful: person ? PEOPLE : meaningful, spare: SPARE };
}

function named(value: unknown): value is ResourceIconName {
  return typeof value === "string" && (RESOURCE_ICON_NAMES as readonly string[]).includes(value);
}

export function namedIcon(name: string | undefined): IconSvgElement | undefined {
  return name !== undefined && named(name) ? RESOURCE_ICONS[name].icons[0] : undefined;
}

export function resourceIcons(
  defs: readonly ResourceDef[],
  overrides: Readonly<Record<string, unknown>> = {},
): ReadonlyMap<string, IconSvgElement> {
  const used = new Set<IconSvgElement>();
  const icons = new Map<string, IconSvgElement>();
  const listed = defs.filter((def) => def.operations.list);
  for (const def of [...listed, ...defs.filter((def) => !def.operations.list)]) {
    const override = overrides[def.name];
    if (override !== undefined && !named(override)) continue;
    const { meaningful, spare } = preferred(def, named(override) ? override : undefined);
    const fresh = (choice: IconSvgElement) => def.operations.list && !used.has(choice);
    const icon =
      meaningful.find(fresh) ?? meaningful[0] ?? spare.find(fresh) ?? spare[0] ?? Database01Icon;
    used.add(icon);
    icons.set(def.name, icon);
  }
  return icons;
}
