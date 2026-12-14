import { isRecord } from "@admigo/core/primitives";
import type { AdminResource, Query, ResourceDef } from "@admigo/core";
import { ArrowLeft01Icon, MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { hashKey, useQueries, useQuery } from "@tanstack/react-query";
import { Link, rootRouteId, useMatches, useParams } from "@tanstack/react-router";
import { cn } from "cn";
import {
  cloneElement,
  createContext,
  Fragment,
  use,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { ReactElement, RefObject } from "react";
import { useTranslation } from "react-i18next";
import {
  countQuery,
  defaultQuery,
  isOnePerParent,
  useIdName,
  useRecordFace,
  useRecordHeading,
  PendingName,
  ResourceIcon,
  searchFor,
  useAncestors,
  idOfSegment,
  recordFace,
  recordQuery,
  useCreateCopies,
  STATUS_PATH,
} from "@/entities/resource";
import { useTenancy } from "@/entities/tenant";
import { keys, useAdmin, useCacheValue } from "@/shared/api";
import type { CacheEventFilter } from "@/shared/api";
import { ROUTE_PATHS, useHomeLink, useSettings } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/shadcn";
import { buildCrumbs, crumbKey, foldCrumbs, nestedParents } from "../model/crumbs";
import type { Crumb, NestedParent } from "../model/crumbs";
import type { RecordNameState } from "@/entities/resource";
import { usePageCrumbTrail } from "../model/page-crumbs";
import { useCurrentPlace } from "../model/use-current";
import { LeafLink } from "./nav-rows";
import { useLeafLabel, useNavSpot } from "../model/nav-sections";
import { CountBadge } from "@/shared/ui/data";

const LINK =
  "block max-w-60 truncate rounded-sm text-text-secondary outline-none transition-colors duration-instant hover:text-text-strong focus-visible:focus-ring";
const PAGE = "block max-w-80 truncate font-semibold text-text-strong";
const WORKSPACE_ONLY_WIDE = "max-lg:hidden";
const KEEP_ONE = 1;

export function useCachedRecord(
  crumbs: readonly Crumb[],
): Readonly<Record<string, unknown>> | undefined {
  const record = crumbs.find((crumb) => crumb.kind === "record");
  const key = record === undefined ? undefined : keys.record(record.def.name, record.id);
  const hash = key === undefined ? undefined : hashKey(key);
  const touches = useCallback<CacheEventFilter>(
    (event) => hash !== undefined && hashKey(event.query.queryKey) === hash,
    [hash],
  );
  const cached = useCacheValue(
    (client) => (key === undefined ? undefined : client.getQueryData(key)),
    touches,
  );
  return isRecord(cached) ? cached : undefined;
}

export function useRecordTitle(crumbs: readonly Crumb[]): RecordNameState {
  const record = crumbs.find((crumb) => crumb.kind === "record");
  return useRecordHeading(record?.def, useCachedRecord(crumbs));
}

export function useCrumbText(crumbs: readonly Crumb[]): (crumb: Crumb) => string {
  const { t } = useTranslation();
  const label = useLabel();
  const { brand } = useSettings();
  const creating = useCreateCopies();
  const home = useHomeLink();
  const title = useRecordTitle(crumbs);
  const idName = useIdName();
  const tenancy = useTenancy();
  const face = useRecordFace();
  const tenant =
    tenancy?.current === undefined ? undefined : face(tenancy.resource.def, tenancy.current).title;
  return (crumb) => {
    switch (crumb.kind) {
      case "workspace":
        return tenant ?? brand.name;
      case "home":
        return home.label;
      case "resource":
        return crumb.label ?? label.resource(crumb.def);
      case "hub":
        return crumb.label;
      case "view":
      case "ancestor":
        return crumb.name;
      case "record":
        return title.name ?? idName(crumb.def, crumb.id);
      case "create":
        return creating(crumb.def).title;
      case "edit":
        return t(($) => $.shell.edit);
      case "page":
        return crumb.label;
      default: {
        const never: never = crumb;
        return never;
      }
    }
  };
}

const TextContext = createContext<(crumb: Crumb) => string>((crumb) => crumb.kind);
const NamePendingContext = createContext(false);

function CrumbText({ crumb }: { readonly crumb: Crumb }): ReactElement {
  const text = use(TextContext);
  return crumb.kind === "record" && use(NamePendingContext) ? <PendingName /> : <>{text(crumb)}</>;
}

function usePageTrail(path: string | undefined, label: string | undefined): readonly Crumb[] {
  const { t } = useTranslation();
  const { pages = [] } = useSettings();
  const page = pages.find((candidate) => candidate.path === path);
  const name =
    label ?? page?.label ?? (path === STATUS_PATH ? t(($) => $.widgets.status) : undefined);
  const key = page?.path ?? (name === undefined ? undefined : path);
  if (key === undefined || name === undefined) return [];
  return [{ kind: "page", key, label: name }];
}

function useNestedParents(
  def: ResourceDef | undefined,
  segment: string | undefined,
): readonly NestedParent[] {
  const admin = useAdmin();
  const found =
    def === undefined || segment === undefined
      ? []
      : nestedParents(
          admin.resources.map((handle) => handle.def),
          def,
          idOfSegment(def, segment),
        );
  const records = useQueries({
    queries: found.map((parent) => ({
      ...recordQuery(admin.resource(parent.def.name), parent.id, { batched: true }),
      enabled: parent.def.operations.get,
    })),
  });
  return found.map((parent, index) => {
    const record = records[index]?.data;
    const title = record === undefined ? undefined : recordFace(parent.def, record).title;
    return { ...parent, name: title ?? `#${parent.id}` };
  });
}

export function useCrumbTrail(): readonly Crumb[] {
  const admin = useAdmin();
  const place = useCurrentPlace();
  const { id } = useParams({ strict: false });
  const leaf = useMatches().at(-1);
  const path: string | undefined = leaf?.routeId === rootRouteId ? undefined : leaf?.fullPath;
  const mode =
    path === ROUTE_PATHS.create ? "create" : path === ROUTE_PATHS.edit ? "edit" : undefined;
  const handle = admin.findResource(place.resource);
  const resource = handle?.def;
  const view = resource?.views?.find((candidate) => candidate.id === place.view);
  const ancestors = useAncestors(handle, id);
  const spot = useNavSpot();
  const leafLabel = useLeafLabel();
  const single = spot?.hub !== undefined && spot.hub.leaves.length === 1;
  const name = spot === undefined ? undefined : single ? spot.hub?.label : leafLabel(spot.leaf);
  const first = spot?.hub?.leaves[0];
  const hub: Crumb | undefined =
    spot?.hub === undefined || single || first === undefined
      ? undefined
      : { kind: "hub", label: spot.hub.label, leaf: first };
  const onPage = spot?.leaf.kind === "page";
  const labeled = usePageTrail(path, onPage ? name : undefined);
  const custom = usePageCrumbTrail();
  const pages = custom.length > 0 ? custom : labeled;
  const parents = useNestedParents(resource, id);
  const placed = custom.length > 0 ? undefined : hub;
  return buildCrumbs({
    pages,
    parents,
    ...(placed === undefined ? {} : { hub: placed }),
    ...(name === undefined || onPage ? {} : { label: name }),
    resource,
    view,
    id,
    mode,
    home: path === ROUTE_PATHS.home,
    ancestors: ancestors.map((node) => ({ id: node.id, name: node.label })),
  });
}

const EXACT = { exact: true } as const;

function useCrumbLink(): (crumb: Crumb, className?: string) => ReactElement | undefined {
  const admin = useAdmin();
  const { brand } = useSettings();
  return (crumb, className) => {
    switch (crumb.kind) {
      case "workspace":
        return <Link to={brand.href ?? ROUTE_PATHS.home} className={className} />;
      case "home":
        return <Link to={ROUTE_PATHS.home} className={className} />;
      case "resource":
        return !crumb.def.operations.list ? undefined : (
          <Link
            to={ROUTE_PATHS.list}
            params={{ resource: crumb.def.name }}
            activeOptions={EXACT}
            className={className}
          />
        );
      case "view": {
        const resource = admin.findResource(crumb.def.name);
        const view = crumb.def.views?.find((candidate) => candidate.id === crumb.id);
        const search =
          resource === undefined || view === undefined
            ? undefined
            : searchFor(resource, view.query);
        return (
          <Link
            to={ROUTE_PATHS.list}
            params={{ resource: crumb.def.name }}
            search={search}
            activeOptions={EXACT}
            className={className}
          />
        );
      }
      case "page":
        return crumb.to === undefined ? undefined : (
          <Link to={crumb.to} activeOptions={EXACT} className={className} />
        );
      case "hub":
        return <LeafLink leaf={crumb.leaf} className={className} />;
      case "ancestor":
      case "record":
        return (
          <Link
            to={ROUTE_PATHS.record}
            params={{ resource: crumb.def.name, id: crumb.id }}
            activeOptions={EXACT}
            className={className}
          />
        );
      default:
        return undefined;
    }
  };
}

function Separator({ className }: { readonly className?: string }): ReactElement {
  return (
    <li role="presentation" aria-hidden className={cn("mx-1.5 text-text-tertiary", className)}>
      /
    </li>
  );
}

function Count({
  resource,
  query,
}: {
  readonly resource: AdminResource;
  readonly query: Query;
}): ReactElement | null {
  const count = useQuery(countQuery(resource, query));
  if (count.data === undefined) return null;
  if (count.data <= 1 && isOnePerParent(resource.def)) return null;
  return <CountBadge value={count.data} slot="crumb-count" />;
}

function CrumbCount({ crumb }: { readonly crumb: Crumb }): ReactElement | null {
  const admin = useAdmin();
  const { title } = useSettings();
  if (title.crumbCount === false) return null;
  if (crumb.kind !== "resource" && crumb.kind !== "view") return null;
  const resource = admin.findResource(crumb.def.name);
  if (resource === undefined) return null;
  const view =
    crumb.kind === "view"
      ? crumb.def.views?.find((candidate) => candidate.id === crumb.id)
      : undefined;
  return (
    <Count
      resource={resource}
      query={view?.query ?? { ...defaultQuery(resource.def), filters: [] }}
    />
  );
}

function CrumbItem({
  crumb,
  final,
  className,
}: {
  readonly crumb: Crumb;
  readonly final: boolean;
  readonly className?: string;
}): ReactElement {
  const link = useCrumbLink();
  const target = final ? undefined : link(crumb, LINK);
  return (
    <li className={cn("flex items-center gap-1.5", final ? "min-w-0" : "shrink-0", className)}>
      {crumb.kind === "resource" ? (
        <ResourceIcon
          def={crumb.def}
          className={cn("size-4 shrink-0", final ? "text-text-strong" : "text-icon")}
        />
      ) : null}
      {target === undefined ? (
        <span aria-current={final ? "page" : undefined} className={final ? PAGE : LINK}>
          <CrumbText crumb={crumb} />
        </span>
      ) : (
        cloneElement(target, undefined, <CrumbText crumb={crumb} />)
      )}
      {final ? <CrumbCount crumb={crumb} /> : null}
    </li>
  );
}

function Hidden({ crumbs }: { readonly crumbs: readonly Crumb[] }): ReactElement {
  const { t } = useTranslation();
  const link = useCrumbLink();
  return (
    <li className="flex">
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t(($) => $.shell.hiddenCrumbs)}
          className="flex size-7 items-center justify-center rounded-md text-text-secondary outline-none transition-colors duration-instant hover:bg-fill-subtle hover:text-text-strong focus-visible:focus-ring"
        >
          <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={1.5} className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {crumbs.map((crumb) => (
            <DropdownMenuItem key={crumbKey(crumb)} render={link(crumb)}>
              <CrumbText crumb={crumb} />
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

function Back({ crumbs }: { readonly crumbs: readonly Crumb[] }): ReactElement | null {
  const link = useCrumbLink();
  const parent = crumbs.at(-2);
  const last = crumbs.at(-1);
  if (last === undefined) return null;
  const target =
    parent === undefined || parent.kind === "workspace"
      ? undefined
      : link(
          parent,
          "flex min-w-0 items-center gap-1 rounded-sm font-medium text-text-strong outline-none transition-colors duration-instant hover:text-text-secondary focus-visible:focus-ring",
        );
  if (target === undefined || parent === undefined) {
    return (
      <span className={PAGE}>
        <CrumbText crumb={last} />
      </span>
    );
  }
  return cloneElement(
    target,
    undefined,
    <>
      <HugeiconsIcon
        data-slot="chevron"
        icon={ArrowLeft01Icon}
        strokeWidth={1.5}
        className="size-3 shrink-0 rtl:rotate-180"
      />
      <span className="truncate">
        <CrumbText crumb={parent} />
      </span>
    </>,
  );
}

function useOverflow(list: RefObject<HTMLOListElement | null>, signature: string): boolean {
  const [state, setState] = useState({ signature, folded: false });
  const needed = useRef(0);
  useLayoutEffect(() => {
    const element = list.current;
    if (element === null) return undefined;
    needed.current = 0;
    const observer = new ResizeObserver(() => {
      if (element.scrollWidth > element.clientWidth + 1) {
        needed.current = Math.max(needed.current, element.scrollWidth);
        setState({ signature, folded: true });
      } else if (needed.current > 0 && element.clientWidth >= needed.current) {
        setState({ signature, folded: false });
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [list, signature]);
  return state.signature === signature && state.folded;
}

export function Crumbs(): ReactElement {
  const { t } = useTranslation();
  const crumbs = useCrumbTrail();
  const text = useCrumbText(crumbs);
  const naming = useRecordTitle(crumbs).pending;
  const list = useRef<HTMLOListElement>(null);
  const folded = useOverflow(list, crumbs.map(crumbKey).join("/"));
  const [root, ...trail] = crumbs;
  const { title } = useSettings();
  const workspace = title.rootCrumb === false && trail.length > 0 ? undefined : root;
  const shown = folded ? foldCrumbs(trail, KEEP_ONE + 1) : { head: trail, hidden: [], tail: [] };
  return (
    <TextContext value={text}>
      <NamePendingContext value={naming}>
        <nav
          aria-label={t(($) => $.shell.breadcrumbs)}
          className="flex min-w-0 flex-[1_1_auto] text-sm"
        >
          <div className="flex min-w-0 items-center sm:hidden">
            <Back crumbs={crumbs} />
          </div>
          <ol
            ref={list}
            className="-mx-1 flex min-w-0 flex-1 items-center overflow-hidden p-1 max-sm:hidden"
          >
            {workspace === undefined ? null : (
              <>
                <CrumbItem
                  crumb={workspace}
                  final={trail.length === 0}
                  className={trail.length === 0 ? undefined : WORKSPACE_ONLY_WIDE}
                />
                {trail.length === 0 ? null : <Separator className={WORKSPACE_ONLY_WIDE} />}
              </>
            )}
            {shown.head.map((crumb, index) => (
              <Fragment key={crumbKey(crumb)}>
                {index === 0 ? null : <Separator />}
                <CrumbItem
                  crumb={crumb}
                  final={shown.tail.length === 0 && index === shown.head.length - 1}
                />
              </Fragment>
            ))}
            {shown.hidden.length === 0 ? null : (
              <>
                <Separator />
                <Hidden crumbs={shown.hidden} />
              </>
            )}
            {shown.tail.map((crumb, index) => (
              <Fragment key={crumbKey(crumb)}>
                <Separator />
                <CrumbItem crumb={crumb} final={index === shown.tail.length - 1} />
              </Fragment>
            ))}
          </ol>
        </nav>
      </NamePendingContext>
    </TextContext>
  );
}
