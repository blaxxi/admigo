import type { AdminResource, FieldDef, Query } from "@admigo/core";
import { useQueries } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import { useInlineSave } from "@/features/edit-record";
import type { InlineOutcome } from "@/features/edit-record";
import { listQuery, rowKey, useNearNow } from "@/entities/resource";
import { BOARD_PAGE, boardPlan, columnQuery, columnRows } from "./board";
import type { EnumValue, Move, Row } from "./board";

export interface BoardColumn {
  readonly value: EnumValue;
  readonly key: string;
  readonly rows: readonly Row[];
  readonly count: number | undefined;
  readonly loading: boolean;
  readonly fetching: boolean;
  readonly more: boolean;
  readonly error: unknown;
}

export interface Board {
  readonly columns: readonly BoardColumn[];
  readonly movable: boolean;
  readonly loadMore: (key: string) => void;
  readonly move: (row: Row, to: string) => Promise<InlineOutcome>;
  readonly retry: () => void;
}

export function useBoard(resource: AdminResource, query: Query, field: FieldDef): Board {
  const { def } = resource;
  const cursor = resource.capabilities().cursor;
  const inline = useInlineSave(resource);
  const target = useMemo(() => inline.target(field), [inline, field]);
  const plan = useMemo(() => boardPlan(query, field), [query, field]);
  const [pages, setPages] = useState<Readonly<Record<string, number>>>({});
  const idOf = (row: Row) => rowKey(def, row);
  const moves = new Map<string, Move>(
    inline.pending.map(({ row, values }) => [
      idOf(row),
      { row: { ...row, ...values }, from: String(row[field.name]), to: String(values[field.name]) },
    ]),
  );
  const near = useNearNow(def, plan.base);
  const parts = near === undefined ? [plan.base] : [near.ahead, near.past];
  const slots = plan.values.flatMap((value) => {
    const key = String(value);
    const count = pages[key] ?? 1;
    const numbers = cursor ? [count] : Array.from({ length: count }, (_, index) => index + 1);
    return parts.flatMap((part, order) =>
      numbers.map((page) => ({ key, value, page, order, part })),
    );
  });
  const results = useQueries({
    queries: slots.map((slot) =>
      listQuery(resource, columnQuery({ ...plan, base: slot.part }, field, slot.value, slot.page)),
    ),
  });
  const columns = plan.values.map((value): BoardColumn => {
    const key = String(value);
    const shown = BOARD_PAGE * (pages[key] ?? 1);
    const streams = parts.map((_, order) =>
      results.filter((__, index) => slots[index]?.key === key && slots[index].order === order),
    );
    const own = streams.flat();
    const fetched = streams
      .flatMap((stream) => stream.flatMap((result) => result.data?.items ?? []))
      .slice(0, near === undefined ? undefined : shown);
    const firsts = streams.map((stream) => stream[0]?.data);
    const totals = firsts.map((first) => first?.total);
    const ready = firsts.every((first) => first !== undefined);
    const { rows, shift } = columnRows(key, field.name, fetched, moves, idOf);
    const total = totals.every((count) => count !== undefined)
      ? totals.reduce<number>((all, count) => all + (count ?? 0), 0)
      : undefined;
    const lasts = streams.map((stream) => stream.at(-1)?.data);
    return {
      value,
      key,
      rows,
      count: total === undefined ? (ready ? rows.length : undefined) : total + shift,
      loading: !ready && own.some((result) => result.isFetching),
      fetching: own.some((result) => result.isFetching),
      more: cursor
        ? lasts.some((last) => last?.nextCursor !== undefined)
        : total === undefined
          ? lasts.some((last) => (last?.items.length ?? 0) >= (last === undefined ? 1 : BOARD_PAGE))
          : fetched.length < total,
      error: ready ? null : (own.find((result) => result.error !== null)?.error ?? null),
    };
  });
  const loadMore = useCallback(
    (key: string) => setPages((current) => ({ ...current, [key]: (current[key] ?? 1) + 1 })),
    [],
  );
  const move = useCallback(
    async (row: Row, to: string): Promise<InlineOutcome> => {
      const value = field.enumValues?.find((option) => String(option) === to);
      return target === undefined || value === undefined
        ? { ok: false, message: undefined, field }
        : inline.save(row, [{ target, value }]);
    },
    [field, inline, target],
  );
  const retry = useCallback(() => {
    for (const result of results) if (result.error !== null) void result.refetch();
  }, [results]);
  return { columns, movable: target !== undefined, loadMore, move, retry };
}
