import {
  Virtualizer,
  defaultRangeExtractor,
  elementScroll,
  observeElementOffset,
  observeElementRect,
} from "@tanstack/react-virtual";
import type { VirtualItem } from "@tanstack/react-virtual";
import { useLayoutEffect, useState, useSyncExternalStore } from "react";

export interface BodyWindowOptions {
  readonly count: number;
  readonly enabled: boolean;
  readonly scroller: HTMLElement | null;
  readonly estimate: number;
  readonly overscan: number;
  readonly keyOf: (index: number) => string;
  readonly keep: readonly number[];
}

export interface BodyWindow {
  readonly items: readonly VirtualItem[];
  readonly total: number;
  readonly measure: (node: Element | null) => void;
}

function sameItems(a: readonly VirtualItem[], b: readonly VirtualItem[]): boolean {
  return (
    a.length === b.length &&
    a.every((item, at) => {
      const other = b[at];
      return (
        other !== undefined &&
        item.key === other.key &&
        item.start === other.start &&
        item.end === other.end
      );
    })
  );
}

function windowStore() {
  const listeners = new Set<() => void>();
  const virtualizer = new Virtualizer<HTMLElement, Element>({
    count: 0,
    getScrollElement: () => null,
    estimateSize: () => 0,
    scrollToFn: elementScroll,
    observeElementRect,
    observeElementOffset,
  });
  let shown: BodyWindow = { items: [], total: 0, measure: virtualizer.measureElement };
  const refresh = () => {
    const items = virtualizer.getVirtualItems();
    const total = virtualizer.getTotalSize();
    if (total === shown.total && sameItems(items, shown.items)) return;
    shown = { items, total, measure: virtualizer.measureElement };
    for (const listener of listeners) listener();
  };
  return {
    configure(options: BodyWindowOptions): void {
      virtualizer.setOptions({
        count: options.count,
        enabled: options.enabled,
        getScrollElement: () => options.scroller,
        estimateSize: () => options.estimate,
        overscan: options.overscan,
        getItemKey: options.keyOf,
        rangeExtractor: (range) =>
          [...new Set([...defaultRangeExtractor(range), ...options.keep])].sort((a, b) => a - b),
        scrollToFn: elementScroll,
        observeElementRect,
        observeElementOffset,
        onChange: refresh,
      });
      virtualizer._willUpdate();
      refresh();
    },
    mount: () => virtualizer._didMount(),
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    snapshot: () => shown,
  };
}

export function useBodyWindow(options: BodyWindowOptions): BodyWindow {
  const [store] = useState(windowStore);
  useLayoutEffect(() => store.mount(), [store]);
  useLayoutEffect(() => {
    store.configure(options);
  });
  return useSyncExternalStore(store.subscribe, store.snapshot);
}
