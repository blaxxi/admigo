import type { FieldDef } from "@admigo/core";
import { useHotkeys } from "@tanstack/react-hotkeys";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { KeyboardEvent } from "react";
import { isTyping, useStoredJson, writeStoredJson } from "@/shared/lib";
import type { Row, ViewContext, ViewRows } from "./use-view";

const READ_KEY = "admigo:read:";
const MAX_READ = 500;

interface ReadState {
  readonly since: string | undefined;
  readonly read: readonly string[];
  readonly unread: readonly string[];
}

function ids(value: unknown): readonly string[] {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
}

function parseRead(value: unknown): ReadState {
  if (typeof value !== "object" || value === null)
    return { since: undefined, read: [], unread: [] };
  const since: unknown = Reflect.get(value, "since");
  return {
    since: typeof since === "string" ? since : undefined,
    read: ids(Reflect.get(value, "read")),
    unread: ids(Reflect.get(value, "unread")),
  };
}

export interface ReadMarks {
  readonly unread: (id: string, row: Row) => boolean;
  readonly mark: (id: string, read: boolean) => void;
}

export function useReadMarks(resource: string, time: FieldDef | undefined): ReadMarks {
  const key = `${READ_KEY}${resource}`;
  const state = useStoredJson(key, parseRead);
  const [opened] = useState(() => new Date().toISOString());
  const since = state.since ?? opened;
  useEffect(() => {
    if (state.since === undefined) writeStoredJson(key, { ...state, since: opened });
  }, [key, opened, state]);
  const read = useMemo(() => new Set(state.read), [state.read]);
  const flagged = useMemo(() => new Set(state.unread), [state.unread]);
  const unread = useCallback(
    (id: string, row: Row) => {
      if (flagged.has(id)) return true;
      if (read.has(id)) return false;
      const at = time === undefined ? undefined : row[time.name];
      return typeof at === "string" && Date.parse(at) > Date.parse(since);
    },
    [flagged, read, since, time],
  );
  const mark = useCallback(
    (id: string, done: boolean) => {
      const others = (list: readonly string[]) => list.filter((entry) => entry !== id);
      writeStoredJson(key, {
        since,
        read: (done ? [id, ...others(state.read)] : others(state.read)).slice(0, MAX_READ),
        unread: (done ? others(state.unread) : [id, ...others(state.unread)]).slice(0, MAX_READ),
      });
    },
    [key, since, state.read, state.unread],
  );
  return { unread, mark };
}

export interface FeedCursor {
  readonly current: Row | undefined;
  readonly currentId: string | undefined;
  readonly replyKey: number;
  readonly select: (row: Row | undefined) => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
}

export function useFeedCursor(
  view: ViewContext,
  shown: readonly Row[],
  rows: ViewRows,
  marks: ReadMarks,
  activeId: string | undefined,
): FeedCursor {
  const { def } = view;
  const [picked, setPicked] = useState<string | undefined>(activeId);
  const [replyKey, setReplyKey] = useState(0);
  const current = shown.find((row) => view.idOf(row) === picked) ?? shown[0];
  const currentId = current === undefined ? undefined : view.idOf(current);
  const select = (row: Row | undefined) => {
    if (row === undefined) return;
    const id = view.idOf(row);
    setPicked(id);
    marks.mark(id, true);
    document.getElementById(`feed-${def.name}-${id}`)?.scrollIntoView({ block: "nearest" });
  };
  const step = (delta: number) => {
    const index = shown.findIndex((row) => view.idOf(row) === currentId);
    const next = shown[Math.min(Math.max(index + delta, 0), shown.length - 1)];
    select(next);
    if (index + delta >= shown.length - 1) rows.loadMore();
  };
  useHotkeys([
    { hotkey: "J", callback: () => (isTyping() ? undefined : step(1)) },
    { hotkey: "K", callback: () => (isTyping() ? undefined : step(-1)) },
    {
      hotkey: "U",
      callback: () => {
        if (isTyping() || current === undefined || currentId === undefined) return;
        marks.mark(currentId, marks.unread(currentId, current));
      },
    },
    {
      hotkey: "R",
      callback: () => {
        if (!isTyping()) setReplyKey((key) => key + 1);
      },
    },
  ]);
  return {
    current,
    currentId,
    replyKey,
    select,
    onKeyDown: (event) => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        step(1);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        step(-1);
      } else if (event.key === "Enter" && currentId !== undefined) {
        event.preventDefault();
        view.open(currentId);
      }
    },
  };
}
