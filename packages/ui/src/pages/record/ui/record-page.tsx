import { isRecord } from "@admigo/core/primitives";
import type { AdminResource } from "@admigo/core";
import { ArrowDown01Icon, ArrowUp01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useNavigate, useParams, useRouter, useRouterState } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import {
  defaultQuery,
  recallList,
  routeSearch,
  searchFor,
  usePermissions,
  useRecord,
} from "@/entities/resource";
import { useEditRecord, ItemLinkProvider, RecordActionOpener } from "@/features/edit-record";
import { useRememberRecord } from "@/features/search-global";
import { useAdmin } from "@/shared/api";
import {
  ACTION_PARAM,
  ITEM_PARAM,
  recordSettings,
  ROUTE_PATHS,
  TAB_PARAM,
  useSettings,
} from "@/shared/config";
import { Button } from "@/shared/ui/shadcn";
import { HeaderSlot, usePageCrumbs, usePageTitle } from "@/widgets/app-shell";
import { useSiblings } from "@/widgets/record-view";
import { RecordLayout } from "./record-layout";
import { isTyping } from "@/shared/lib";

const FIND_FOR_MS = 5000;

interface DeepAction {
  readonly action: string;
  readonly item?: string;
}

interface DeepLink {
  readonly action: DeepAction | undefined;
  readonly drop: () => void;
  readonly clear: () => void;
  readonly open: (operation: string, item: string) => void;
}

function useDeepAction(): DeepLink {
  const navigate = useNavigate();
  const router = useRouter();
  const searchStr = useRouterState({ select: (state) => state.location.searchStr });
  const search = new URLSearchParams(searchStr);
  const wanted = search.get(ACTION_PARAM) ?? undefined;
  const item = search.get(ITEM_PARAM) ?? undefined;
  const [action, setAction] = useState<DeepAction | undefined>(
    wanted === undefined ? undefined : { action: wanted, ...(item === undefined ? {} : { item }) },
  );
  if (wanted !== undefined && (wanted !== action?.action || item !== action.item))
    setAction({ action: wanted, ...(item === undefined ? {} : { item }) });
  const replace = useCallback(
    (change: (params: URLSearchParams) => void) => {
      const params = new URLSearchParams(router.state.location.searchStr);
      change(params);
      void navigate({ to: ".", search: routeSearch(params), replace: true });
    },
    [navigate, router],
  );
  const drop = useCallback(
    () =>
      replace((params) => {
        params.delete(ACTION_PARAM);
        params.delete(ITEM_PARAM);
      }),
    [replace],
  );
  useEffect(() => {
    if (wanted !== undefined && item === undefined) drop();
  }, [drop, wanted, item]);
  return {
    action,
    drop,
    clear: () => {
      setAction(undefined);
      drop();
    },
    open: (operation, key) =>
      replace((params) => {
        params.set(ACTION_PARAM, operation);
        params.set(ITEM_PARAM, key);
      }),
  };
}

function useScrollToRelation(): void {
  const searchStr = useRouterState({ select: (state) => state.location.searchStr });
  const tab = new URLSearchParams(searchStr).get(TAB_PARAM);
  useEffect(() => {
    if (tab === null) return undefined;
    const selector = `[data-slot="related-list"][data-relation="${CSS.escape(tab)}"]`;
    const reveal = () => {
      const found = document.querySelector(selector);
      if (found === null) return false;
      if (found.closest('[role="tabpanel"]') === null) found.scrollIntoView({ block: "start" });
      return true;
    };
    if (reveal()) return undefined;
    const observer = new MutationObserver(() => {
      if (reveal()) observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    const stop = setTimeout(() => observer.disconnect(), FIND_FOR_MS);
    return () => {
      observer.disconnect();
      clearTimeout(stop);
    };
  }, [tab]);
}

const NO_CRUMBS = [] as const;

function useRecordHead(resource: AdminResource, id: string): void {
  const { records } = useSettings();
  const { record } = useRecord(resource, id);
  const own = recordSettings(records, resource.def.name);
  const row = isRecord(record) ? record : undefined;
  const title =
    typeof own.documentTitle === "string" || own.documentTitle === undefined
      ? own.documentTitle
      : row === undefined
        ? undefined
        : own.documentTitle(row);
  usePageTitle(title);
  usePageCrumbs(row === undefined || own.crumbs === undefined ? NO_CRUMBS : own.crumbs(row));
}

function RecordContent({
  resource,
  id,
}: {
  readonly resource: AdminResource;
  readonly id: string;
}): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { def } = resource;
  const query = recallList(def.name) ?? defaultQuery(def);
  const updatable = usePermissions(resource).update.allowed;
  const siblings = useSiblings(resource, query, id);
  useRememberRecord(def.name, id);
  const deep = useDeepAction();
  const action = deep.action;
  const openEdit = useEditRecord();
  useScrollToRelation();
  useRecordHead(resource, id);
  const go = (target: string | undefined) => {
    if (target !== undefined) {
      void navigate({ to: ROUTE_PATHS.record, params: { resource: def.name, id: target } });
    }
  };
  useHotkey("J", () => {
    if (!isTyping()) go(siblings.next);
  });
  useHotkey("K", () => {
    if (!isTyping()) go(siblings.previous);
  });
  useHotkey("E", () => {
    if (!isTyping() && updatable) openEdit(def.name, id);
  });
  useHotkey("Escape", () => {
    if (
      isTyping() ||
      document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')
    )
      return;
    void navigate({
      to: ROUTE_PATHS.list,
      params: { resource: def.name },
      search: searchFor(resource, query),
    });
  });
  return (
    <>
      {siblings.position === undefined || siblings.total === undefined ? null : (
        <HeaderSlot>
          <span className="flex items-center gap-1 pe-2">
            <span className="me-1 text-xs text-text-secondary tabular-nums max-sm:hidden">
              {t(($) => $.record.position, { index: siblings.position, total: siblings.total })}
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t(($) => $.record.previous)}
              aria-keyshortcuts="K"
              disabled={siblings.previous === undefined}
              onClick={() => go(siblings.previous)}
            >
              <HugeiconsIcon icon={ArrowUp01Icon} strokeWidth={1.5} />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t(($) => $.record.next)}
              aria-keyshortcuts="J"
              disabled={siblings.next === undefined}
              onClick={() => go(siblings.next)}
            >
              <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={1.5} />
            </Button>
          </span>
        </HeaderSlot>
      )}
      <ItemLinkProvider value={deep.open}>
        <RecordLayout key={id} resource={def.name} id={id} />
      </ItemLinkProvider>
      {action === undefined ? null : (
        <RecordActionOpener
          key={`${action.action}:${action.item ?? ""}`}
          resource={resource}
          id={id}
          operationId={action.action}
          {...(action.item === undefined ? {} : { item: action.item })}
          onLaunched={deep.drop}
          onClosed={deep.clear}
        />
      )}
    </>
  );
}

export function RecordPage(): ReactElement | null {
  const admin = useAdmin();
  const { resource: name, id } = useParams({ strict: false });
  const resource = admin.findResource(name);
  if (resource === undefined || id === undefined) return null;
  return <RecordContent key={resource.def.name} resource={resource} id={id} />;
}
