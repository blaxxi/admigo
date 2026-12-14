import type { AdminResource, Id } from "@admigo/core";
import {
  Add01Icon,
  DashboardSquare01Icon,
  InformationCircleIcon,
  Moon02Icon,
  Sun03Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import {
  isBrowsable,
  AncestorPath,
  MatchedLocale,
  RecordMark,
  routeSearch,
  useIdName,
  useRecordFace,
  useRecordName,
  ResourceIcon,
  recordId,
  titleField,
  useAncestors,
  useTellApart,
  recordQuery,
  useCreateCopies,
} from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import {
  CREATE_PARAM,
  findKind,
  reachablePages,
  ownText,
  ROUTE_PATHS,
  useKindFormat,
  useHomeLink,
  useSettings,
} from "@/shared/config";
import type { PageNav } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import { useAppearance, useDelayedVisibility } from "@/shared/lib";
import {
  Command,
  CommandDialog,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  Kbd,
  Skeleton,
} from "@/shared/ui/shadcn";
import { useRecentRecords } from "../model/recent";
import { MIN_TERM_LENGTH, useGlobalSearch } from "../model/use-global-search";

export interface CommandPaletteProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onAbout?: () => void;
  readonly order?: readonly string[];
  readonly labels?: Readonly<Record<string, string>>;
}

function inOrder(
  resources: readonly AdminResource[],
  order: readonly string[],
): readonly AdminResource[] {
  const rank = (resource: AdminResource) => {
    const index = order.indexOf(resource.def.name);
    return index === -1 ? order.length : index;
  };
  return resources.toSorted((left, right) => rank(left) - rank(right));
}

const SKELETON_ROWS = 3;
const GOTO_ICON = "size-4 text-icon";
const NO_LABELS: Readonly<Record<string, string>> = {};
const RECENT_SHOWN = 5;

function HitMark({
  resource,
  id,
  title,
}: {
  readonly resource: AdminResource;
  readonly id: Id;
  readonly title: string;
}): ReactElement {
  const loaded = useQuery(recordQuery(resource, id, { batched: true }));
  const recordFace = useRecordFace();
  const row = loaded.data ?? { [resource.def.idField]: id };
  const face = { ...recordFace(resource.def, row), title };
  return <RecordMark def={resource.def} face={face} size={20} always />;
}

function HitTitle({
  resource,
  id,
  title,
  term,
}: {
  readonly resource: AdminResource;
  readonly id: Id;
  readonly title: string;
  readonly term: string;
}): ReactElement {
  const loaded = useQuery(recordQuery(resource, id, { batched: true }));
  const field = titleField(resource.def);
  const row = loaded.data;
  const shown = useRecordName(resource.def, row) ?? title;
  return (
    <>
      <span className="truncate">{shown}</span>
      {field?.type !== "translatable" || row === undefined ? null : (
        <MatchedLocale field={field} value={row[field.name]} term={term} />
      )}
    </>
  );
}

type Hit = ReturnType<typeof useGlobalSearch>["groups"][number]["hits"][number];

function HitGroup({
  resource,
  hits,
  term,
  heading,
  onPick,
}: {
  readonly resource: AdminResource;
  readonly hits: readonly Hit[];
  readonly term: string;
  readonly heading: string;
  readonly onPick: (id: Id) => void;
}): ReactElement {
  const loaded = useQueries({
    queries: hits.map((hit) => recordQuery(resource, hit.id, { batched: true })),
  });
  const rows = loaded.flatMap((result) => (result.data === undefined ? [] : [result.data]));
  const apart = useTellApart(resource.def, rows);
  const subtitled = resource.def.fields.find(
    (field) => field.name === resource.def.globalSearch?.subtitle,
  );
  const settings = useSettings();
  const kindFormat = useKindFormat(resource.def.name);
  const kind =
    subtitled === undefined ? undefined : findKind(settings, subtitled, resource.def.name);
  const rowOf = (hit: Hit) =>
    rows.find((candidate) => String(recordId(resource.def, candidate)) === String(hit.id));
  const hint = (hit: Hit) => {
    const row = rowOf(hit);
    if (row === undefined) return hit.subtitle;
    const shown =
      subtitled === undefined
        ? undefined
        : ownText(kind, row[subtitled.name], subtitled, kindFormat);
    return shown ?? hit.subtitle ?? apart(row);
  };
  const { icon, subtitleStyle = "inline" } = resource.def.globalSearch ?? {};
  const end = subtitleStyle !== "inline";
  return (
    <CommandGroup heading={heading}>
      {hits.map((hit) => (
        <CommandItem
          key={`${hit.resource}:${String(hit.id)}`}
          value={`${hit.resource}:${String(hit.id)}`}
          onSelect={() => onPick(hit.id)}
        >
          {icon === "resource" ? (
            <ResourceIcon def={resource.def} className="size-4 shrink-0 text-icon" />
          ) : (
            <HitMark resource={resource} id={hit.id} title={hit.title} />
          )}
          <HitPath resource={resource} id={hit.id} />
          <HitTitle resource={resource} id={hit.id} title={hit.title} term={term} />
          {hint(hit) === undefined ? null : (
            <span
              data-slot="hit-hint"
              className={cn(
                "truncate text-xs font-normal text-text-tertiary",
                end && "ms-auto shrink-0 ps-3",
                subtitleStyle === "mono-end" && "font-mono",
              )}
            >
              {hint(hit)}
            </span>
          )}
          {icon === undefined ? (
            <ResourceIcon
              def={resource.def}
              className={cn("size-4 shrink-0 text-icon", !end && "ms-auto")}
            />
          ) : null}
        </CommandItem>
      ))}
    </CommandGroup>
  );
}

function Hint({ keys, label }: { readonly keys: string; readonly label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Kbd>{keys}</Kbd>
      {label}
    </span>
  );
}

function HitPath({
  resource,
  id,
}: {
  readonly resource: AdminResource;
  readonly id: Id;
}): ReactElement | null {
  const ancestors = useAncestors(resource, id);
  return <AncestorPath names={ancestors.map((node) => node.label)} tight={false} size="sm" />;
}

const MAX_LIST_PX = 400;
const VIEWPORT_SHARE = 0.6;
const LIST_PADDING_PX = 6;

function fitToWholeRows(list: HTMLElement | null): void {
  if (list === null) return;
  const cap = Math.min(MAX_LIST_PX, window.innerHeight * VIEWPORT_SHARE);
  const bottoms = [...list.querySelectorAll<HTMLElement>("[cmdk-item], [cmdk-group-heading]")]
    .map((item) => {
      let offset = item.offsetHeight;
      let node: HTMLElement | null = item;
      while (node !== null && node !== list) {
        offset += node.offsetTop;
        node = node.offsetParent instanceof HTMLElement ? node.offsetParent : null;
      }
      return offset + LIST_PADDING_PX;
    })
    .filter((bottom) => bottom <= cap);
  const fit = bottoms.length === 0 ? cap : Math.max(...bottoms);
  list.style.maxHeight = `${Math.ceil(fit)}px`;
}

interface Recent {
  readonly resource: AdminResource;
  readonly id: string;
}

function recentValue({ resource, id }: Recent): string {
  return `recent:${resource.def.name}:${id}`;
}

function useRecent(shown: boolean): readonly Recent[] {
  const admin = useAdmin();
  const stored = useRecentRecords();
  if (!shown) return [];
  return stored
    .flatMap(({ resource: name, id }) => {
      const resource = admin.findResource(name);
      return resource?.def.operations.get === true ? [{ resource, id }] : [];
    })
    .slice(0, RECENT_SHOWN);
}

function firstValue(
  groups: ReturnType<typeof useGlobalSearch>["groups"],
  recent: readonly Recent[],
  home: boolean,
  places: readonly { readonly kind: "page" | "resource"; readonly key: string }[],
): string {
  const hit = groups[0]?.hits[0];
  if (hit !== undefined) return `${hit.resource}:${String(hit.id)}`;
  const opened = recent[0];
  if (opened !== undefined) return recentValue(opened);
  if (home) return HOME_VALUE;
  const place = places[0];
  if (place === undefined) return THEME_VALUE;
  return place.kind === "page" ? `page:${place.key}` : `goto:${place.key}`;
}

const HOME_VALUE = "goto:home";
const THEME_VALUE = "action:theme";
const ABOUT_VALUE = "action:about";

type Go = (run: () => Promise<void>) => void;

function RecentGroup({
  recent,
  onOpen,
}: {
  readonly recent: readonly Recent[];
  readonly onOpen: (resource: AdminResource, id: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const idName = useIdName();
  return (
    <CommandGroup heading={t(($) => $.search.recent)}>
      {recent.map((opened) => {
        const { resource, id } = opened;
        const title = idName(resource.def, id);
        return (
          <CommandItem
            key={recentValue(opened)}
            value={recentValue(opened)}
            onSelect={() => onOpen(resource, id)}
          >
            <HitMark resource={resource} id={id} title={title} />
            <HitTitle resource={resource} id={id} title={title} term="" />
            <ResourceIcon def={resource.def} className="ms-auto size-4 shrink-0 text-icon" />
          </CommandItem>
        );
      })}
    </CommandGroup>
  );
}

type Place =
  | { readonly kind: "page"; readonly key: string; readonly page: PageNav }
  | { readonly kind: "resource"; readonly key: string; readonly def: AdminResource["def"] };

function PlaceItem({
  place,
  label,
  go,
}: {
  readonly place: Place;
  readonly label: string;
  readonly go: Go;
}): ReactElement {
  const navigate = useNavigate();
  if (place.kind === "page") {
    return (
      <CommandItem
        value={`page:${place.key}`}
        onSelect={() => go(() => navigate({ to: place.key }))}
      >
        {place.page.icon === undefined ? (
          <HugeiconsIcon
            icon={DashboardSquare01Icon}
            strokeWidth={1.5}
            className="size-4 text-icon"
          />
        ) : (
          <span className="flex size-4 items-center justify-center text-icon [&>svg]:size-4">
            {place.page.icon}
          </span>
        )}
        {label}
      </CommandItem>
    );
  }
  return (
    <CommandItem
      value={`goto:${place.key}`}
      onSelect={() => go(() => navigate({ to: ROUTE_PATHS.list, params: { resource: place.key } }))}
    >
      <ResourceIcon def={place.def} className="size-4 shrink-0 text-icon" />
      {label}
    </CommandItem>
  );
}

function ActionsGroup({
  needle,
  order,
  close,
  onAbout,
  go,
}: {
  readonly needle: string;
  readonly order: readonly string[];
  readonly close: () => void;
  readonly onAbout: (() => void) | undefined;
  readonly go: Go;
}): ReactElement | null {
  const { t } = useTranslation();
  const label = useLabel();
  const admin = useAdmin();
  const navigate = useNavigate();
  const appearance = useAppearance();
  const settings = useSettings();
  const creating = useCreateCopies();
  const matches = (text: string) => text.toLocaleLowerCase().includes(needle);
  const addLabel = (resource: AdminResource) => {
    const given = settings.forms?.[resource.def.name]?.copy?.create;
    const named =
      label.resourceOneInline(resource.def) !== undefined ||
      given?.label !== undefined ||
      given?.title !== undefined;
    return named
      ? creating(resource.def).label
      : t(($) => $.search.addTo, { resource: label.resourceInline(resource.def) });
  };
  const additions =
    needle.length < MIN_TERM_LENGTH
      ? []
      : inOrder(
          admin.resources.filter(
            (resource) => resource.def.operations.create && matches(addLabel(resource)),
          ),
          order,
        );
  const dark = appearance.resolved === "dark";
  const themeLabel = dark ? t(($) => $.search.lightTheme) : t(($) => $.search.darkTheme);
  const themeShown =
    appearance.switchable && (needle === "" || themeLabel.toLocaleLowerCase().includes(needle));
  const aboutLabel = t(($) => $.appearance.about);
  const aboutShown =
    onAbout !== undefined && (needle === "" || aboutLabel.toLocaleLowerCase().includes(needle));
  if (!(themeShown || aboutShown || additions.length > 0)) return null;
  return (
    <CommandGroup heading={t(($) => $.search.actions)}>
      {additions.map((resource) => (
        <CommandItem
          key={resource.def.name}
          value={`new:${resource.def.name}`}
          onSelect={() =>
            go(() =>
              typeof settings.forms?.[resource.def.name]?.create === "object"
                ? navigate({
                    to: ROUTE_PATHS.list,
                    params: { resource: resource.def.name },
                    search: routeSearch(new URLSearchParams({ [CREATE_PARAM]: "1" })),
                  })
                : navigate({ to: ROUTE_PATHS.create, params: { resource: resource.def.name } }),
            )
          }
        >
          <HugeiconsIcon icon={Add01Icon} strokeWidth={1.75} className="size-4 text-icon" />
          {addLabel(resource)}
        </CommandItem>
      ))}
      {themeShown ? (
        <CommandItem
          value={THEME_VALUE}
          onSelect={() => {
            close();
            appearance.setScheme(dark ? "light" : "dark");
          }}
        >
          <HugeiconsIcon
            icon={dark ? Sun03Icon : Moon02Icon}
            strokeWidth={1.75}
            className="size-4 text-foreground-faint"
          />
          {themeLabel}
        </CommandItem>
      ) : null}
      {aboutShown ? (
        <CommandItem
          value={ABOUT_VALUE}
          onSelect={() => {
            close();
            onAbout?.();
          }}
        >
          <HugeiconsIcon
            icon={InformationCircleIcon}
            strokeWidth={1.75}
            className="size-4 text-foreground-faint"
          />
          {aboutLabel}
        </CommandItem>
      ) : null}
    </CommandGroup>
  );
}

function Results({
  term,
  close,
  select,
  onAbout,
  order,
  labels,
}: {
  readonly term: string;
  readonly close: () => void;
  readonly onAbout: (() => void) | undefined;
  readonly select: (value: string) => void;
  readonly order: readonly string[];
  readonly labels: Readonly<Record<string, string>>;
}) {
  const { t } = useTranslation();
  const label = useLabel();
  const admin = useAdmin();
  const navigate = useNavigate();
  const search = useGlobalSearch(term);
  const loading = useDelayedVisibility(search.searching && search.groups.length === 0);
  const needle = term.trim().toLocaleLowerCase();
  const matches = (text: string) => text.toLocaleLowerCase().includes(needle);
  const destinationLabel = (def: AdminResource["def"]) => labels[def.name] ?? label.resource(def);
  const listed = (key: string) => order.includes(key) || needle.length > 0;
  const destinations = inOrder(
    admin.resources.filter(
      ({ def }) => isBrowsable(def) && listed(def.name) && matches(destinationLabel(def)),
    ),
    order,
  );
  const home = useHomeLink();
  const homeLabel = home.label;
  const homeShown = matches(homeLabel);
  const settings = useSettings();
  const pageLabel = (page: PageNav) => labels[page.path] ?? page.label ?? "";
  const pages = reachablePages(settings.pages)
    .filter((page) => page.label !== undefined || labels[page.path] !== undefined)
    .filter((page) => listed(page.path) && matches(pageLabel(page)));
  const rank = (key: string) => {
    const index = order.indexOf(key);
    return index === -1 ? order.length : index;
  };
  const places = [
    ...pages.map((page) => ({ kind: "page" as const, key: page.path, page })),
    ...destinations.map(({ def }) => ({ kind: "resource" as const, key: def.name, def })),
  ].toSorted((left, right) => rank(left.key) - rank(right.key));
  const recent = useRecent(needle === "");
  const list = useRef<HTMLDivElement>(null);
  const first = firstValue(search.groups, recent, homeShown, places);
  useEffect(() => select(first), [first, select]);
  useLayoutEffect(() => fitToWholeRows(list.current));

  function go(run: () => Promise<void>): void {
    close();
    void run();
  }

  return (
    <CommandList ref={list}>
      {loading ? (
        <div aria-busy className="flex flex-col gap-2 p-3">
          <span className="sr-only">{t(($) => $.states.loading.announcement)}</span>
          {Array.from({ length: SKELETON_ROWS }, (_, index) => (
            <Skeleton key={index} className="h-6 w-2/3" />
          ))}
        </div>
      ) : null}
      {recent.length === 0 ? null : (
        <RecentGroup
          recent={recent}
          onOpen={(resource, id) =>
            go(() =>
              navigate({ to: ROUTE_PATHS.record, params: { resource: resource.def.name, id } }),
            )
          }
        />
      )}
      {search.groups.map(({ resource, hits }) => (
        <HitGroup
          key={resource.def.name}
          resource={resource}
          hits={hits}
          term={search.term}
          heading={resource.def.globalSearch?.group ?? label.resource(resource.def)}
          onPick={(id) =>
            go(() =>
              navigate({
                to: ROUTE_PATHS.record,
                params: { resource: resource.def.name, id: String(id) },
              }),
            )
          }
        />
      ))}
      {search.failed.map(({ target }) => (
        <CommandItem key={`failed:${target.def.name}`} disabled className="text-text-secondary">
          {t(($) => $.search.failed, { resource: label.resourceInline(target.def) })}
        </CommandItem>
      ))}
      {search.settled && search.groups.length === 0 && search.failed.length === 0 ? (
        <p className="px-2.5 py-2 text-xs text-text-secondary">
          {t(($) => $.search.noResults, { term: search.term })}
        </p>
      ) : null}
      {needle.length > 0 && needle.length < MIN_TERM_LENGTH ? (
        <p className="px-2.5 py-2 text-xs text-text-secondary">{t(($) => $.search.typeMore)}</p>
      ) : null}
      {destinations.length === 0 && !homeShown && pages.length === 0 ? null : (
        <CommandGroup heading={t(($) => $.search.goTo)}>
          {homeShown ? (
            <CommandItem
              value={HOME_VALUE}
              onSelect={() => go(() => navigate({ to: ROUTE_PATHS.home }))}
            >
              {home.icon(GOTO_ICON)}
              {homeLabel}
            </CommandItem>
          ) : null}
          {places.map((place) => (
            <PlaceItem
              key={place.key}
              place={place}
              label={place.kind === "page" ? pageLabel(place.page) : destinationLabel(place.def)}
              go={go}
            />
          ))}
        </CommandGroup>
      )}
      <ActionsGroup needle={needle} order={order} close={close} onAbout={onAbout} go={go} />
    </CommandList>
  );
}

export function CommandPalette({
  open,
  onOpenChange,
  onAbout,
  order = [],
  labels = NO_LABELS,
}: CommandPaletteProps): ReactElement {
  const { t } = useTranslation();
  const [term, setTerm] = useState("");
  const [value, setValue] = useState("");
  const close = () => {
    onOpenChange(false);
    setTerm("");
  };
  return (
    <CommandDialog
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : close())}
      title={t(($) => $.search.title)}
      description={t(($) => $.search.placeholder)}
      className="top-[14vh] max-w-[min(40rem,calc(100%-2rem))] shadow-dialog sm:max-w-160"
    >
      <Command
        shouldFilter={false}
        loop
        value={value}
        onValueChange={setValue}
        label={t(($) => $.search.title)}
      >
        <CommandInput
          autoFocus
          value={term}
          onValueChange={setTerm}
          placeholder={t(($) => $.search.placeholder)}
        />
        <Results
          term={term}
          close={close}
          select={setValue}
          onAbout={onAbout}
          order={order}
          labels={labels}
        />
        <footer className="flex h-9 shrink-0 items-center gap-4 border-t border-border px-4 text-xs text-text-tertiary">
          <Hint keys="↑↓" label={t(($) => $.search.navigate)} />
          <Hint keys="↵" label={t(($) => $.search.open)} />
          <Hint keys="Esc" label={t(($) => $.search.close)} />
        </footer>
      </Command>
    </CommandDialog>
  );
}
