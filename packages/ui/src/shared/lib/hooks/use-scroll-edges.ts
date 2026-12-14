import { useCallback, useState } from "react";

export interface ScrollEdges {
  readonly start: boolean;
  readonly end: boolean;
  readonly focusable: boolean;
}

const SLACK_PX = 1;
const NONE: ScrollEdges = { start: false, end: false, focusable: false };
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function edgesOf(node: HTMLElement): ScrollEdges {
  const offset = Math.abs(node.scrollLeft);
  return {
    start: offset > SLACK_PX,
    end: offset + node.clientWidth < node.scrollWidth - SLACK_PX,
    focusable: node.querySelector(FOCUSABLE) !== null,
  };
}

export function useScrollEdges(): readonly [(node: HTMLElement | null) => void, ScrollEdges] {
  const [edges, setEdges] = useState<ScrollEdges>(NONE);
  const ref = useCallback((node: HTMLElement | null) => {
    if (node === null) return undefined;
    const check = () => {
      const next = edgesOf(node);
      setEdges((current) =>
        current.start === next.start &&
        current.end === next.end &&
        current.focusable === next.focusable
          ? current
          : next,
      );
    };
    const sizes = new ResizeObserver(check);
    const watch = () => {
      sizes.disconnect();
      sizes.observe(node);
      for (const child of node.children) sizes.observe(child);
      check();
    };
    const children = new MutationObserver(watch);
    children.observe(node, { childList: true, subtree: true });
    node.addEventListener("scroll", check, { passive: true });
    watch();
    return () => {
      sizes.disconnect();
      children.disconnect();
      node.removeEventListener("scroll", check);
    };
  }, []);
  return [ref, edges] as const;
}
