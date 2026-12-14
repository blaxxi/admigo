import { useCallback, useState } from "react";

const SCROLLS = new Set(["auto", "scroll"]);
const MAX_TRAIL_SHARE = 0.5;

function scrollportOf(node: HTMLElement): Element {
  for (let parent = node.parentElement; parent !== null; parent = parent.parentElement)
    if (SCROLLS.has(getComputedStyle(parent).overflowY)) return parent;
  return document.scrollingElement ?? document.documentElement;
}

function pixels(value: string): number {
  const parsed = Number.parseFloat(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function contentEnd(port: Element, style: CSSStyleDeclaration): number {
  const top =
    port === document.scrollingElement ? 0 : port.getBoundingClientRect().top + port.clientTop;
  return top + port.scrollHeight - port.scrollTop - pixels(style.paddingBottom);
}

function heightFor(node: HTMLElement, port: Element): number {
  const style = getComputedStyle(port);
  const inner = port.clientHeight - pixels(style.paddingTop) - pixels(style.paddingBottom);
  const trail = Math.max(0, contentEnd(port, style) - node.getBoundingClientRect().bottom);
  return Math.floor(inner - (trail > inner * MAX_TRAIL_SHARE ? 0 : trail));
}

export function useScrollportHeight(): readonly [
  (node: HTMLElement | null) => (() => void) | undefined,
  number | undefined,
] {
  const [height, setHeight] = useState<number | undefined>(undefined);
  const ref = useCallback((node: HTMLElement | null) => {
    if (node === null) return undefined;
    let port = scrollportOf(node);
    const target = (): EventTarget => (port === document.scrollingElement ? window : port);
    const measure = () => {
      const next = heightFor(node, port);
      setHeight(next > 0 ? next : undefined);
    };
    const observer = new ResizeObserver(measure);
    const watch = () => {
      observer.observe(port);
      for (
        let parent = node.parentElement;
        parent !== null && parent !== port;
        parent = parent.parentElement
      )
        observer.observe(parent);
      target().addEventListener("scroll", measure, { passive: true });
    };
    const unwatch = () => {
      observer.disconnect();
      target().removeEventListener("scroll", measure);
    };
    const refind = () => {
      const next = scrollportOf(node);
      if (next !== port) {
        unwatch();
        port = next;
        watch();
      }
      measure();
    };
    watch();
    addEventListener("resize", refind);
    return () => {
      unwatch();
      removeEventListener("resize", refind);
    };
  }, []);
  return [ref, height] as const;
}
