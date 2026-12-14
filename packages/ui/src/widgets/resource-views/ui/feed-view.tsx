import { cn } from "cn";
import { useId } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { eventPlan } from "@/entities/resource";
import { useFormat, useLabel } from "@/shared/i18n";
import { Kbd, Skeleton } from "@/shared/ui/shadcn";
import { useFeedCursor, useReadMarks } from "../model/feed";
import { useQuickEdit } from "../model/use-quick-edit";
import { useViewContext, useViewRows } from "../model/use-view";
import type { RecordSlot, ResourceViewProps, ViewContext } from "../model/use-view";
import { MoreRows, ViewFrame } from "./view-frame";
import { FeedItem, byDay, newestFirst } from "./feed-item";
import { Reading } from "./feed-reading";

export interface FeedItemSlot extends RecordSlot {
  readonly selected: boolean;
  readonly unread: boolean;
}

export interface FeedViewProps extends ResourceViewProps {
  readonly renderItem?: (item: FeedItemSlot) => ReactNode;
}

const SKELETON_ITEMS = 10;

export const SEND_SHORTCUT = "Mod+Enter";

const LIST_WIDTH = "md:w-[24rem] lg:w-[28rem]";

function FeedSkeleton(): ReactElement {
  return (
    <div className="flex min-h-0 flex-1">
      <div className={cn("flex w-full flex-col gap-1 border-e border-border p-2", LIST_WIDTH)}>
        {Array.from({ length: SKELETON_ITEMS }, (_, index) => (
          <div key={index} className="flex gap-2.5 p-2">
            <Skeleton className="size-6 rounded-full" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-3.5 w-1/2" />
              <Skeleton className="h-3.5 w-5/6" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function FeedBody({
  view,
  activeId,
  props,
}: {
  readonly view: ViewContext;
  readonly activeId?: string;
  readonly props: FeedViewProps;
}) {
  const { t } = useTranslation();
  const label = useLabel();
  const format = useFormat();
  const listId = useId();
  const { def, shape } = view;
  const plan = eventPlan(def, shape);
  const rows = useViewRows(view.resource, newestFirst(view.query, plan.time));
  const edit = useQuickEdit(view.resource);
  const marks = useReadMarks(def.name, plan.time);
  const shown = rows.rows.map(edit.shown);
  const { current, currentId, replyKey, select, onKeyDown } = useFeedCursor(
    view,
    shown,
    rows,
    marks,
    activeId,
  );
  return (
    <ViewFrame
      view={view}
      rows={rows}
      label={t(($) => $.views.feed.label, { resource: label.resource(def) })}
      slot="feed-view"
      skeleton={<FeedSkeleton />}
    >
      <div className="flex min-h-0 flex-1">
        <div
          className={cn(
            "flex min-h-0 w-full shrink-0 flex-col md:border-e md:border-border",
            LIST_WIDTH,
          )}
        >
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-1.5 [scrollbar-width:thin]">
            <div
              id={listId}
              role="listbox"
              tabIndex={0}
              aria-label={t(($) => $.views.feed.label, { resource: label.resource(def) })}
              aria-activedescendant={
                currentId === undefined ? undefined : `feed-${def.name}-${currentId}`
              }
              onKeyDown={onKeyDown}
              className="flex flex-col gap-0.5 rounded-md outline-none focus-visible:focus-ring"
            >
              {byDay(shown, plan.time, format).map((group) => (
                <div
                  key={group.key}
                  role="group"
                  aria-labelledby={`${listId}-${group.key}`}
                  className="flex flex-col gap-0.5"
                >
                  <div
                    id={`${listId}-${group.key}`}
                    role="presentation"
                    className="sticky top-0 z-10 bg-background px-2.5 pt-2 pb-1 text-xs font-medium text-text-secondary empty:hidden"
                  >
                    {group.label}
                  </div>
                  {group.rows.map((row) => {
                    const id = view.idOf(row);
                    return (
                      <FeedItem
                        key={id}
                        view={view}
                        plan={plan}
                        row={row}
                        marks={marks}
                        selected={id === currentId}
                        render={props.renderItem}
                        edit={edit}
                        onSelect={() => {
                          select(row);
                          if (window.matchMedia("(width < 48rem)").matches) view.open(id);
                        }}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
            <MoreRows rows={rows} />
          </div>
          <p className="flex h-8 shrink-0 items-center gap-1.5 border-t border-border px-(--gutter) text-xs text-text-tertiary max-md:hidden">
            <Kbd>J</Kbd>
            <Kbd>K</Kbd>
            {t(($) => $.views.feed.keys)}
          </p>
        </div>
        <div className="flex min-h-0 min-w-0 flex-1 max-md:hidden">
          {current === undefined ? (
            <p className="m-auto text-sm text-text-tertiary">{t(($) => $.views.feed.pick)}</p>
          ) : (
            <Reading
              key={currentId}
              view={view}
              plan={plan}
              row={current}
              edit={edit}
              marks={marks}
              replyKey={replyKey}
            />
          )}
        </div>
      </div>
    </ViewFrame>
  );
}

export function FeedView(props: FeedViewProps): ReactElement | null {
  const view = useViewContext(props);
  if (view === undefined) return null;
  return (
    <FeedBody
      key={view.def.name}
      view={view}
      props={props}
      {...(props.activeId === undefined ? {} : { activeId: props.activeId })}
    />
  );
}
