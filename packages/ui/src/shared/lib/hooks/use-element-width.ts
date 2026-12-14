import { flushSync } from "react-dom";
import { useCallback, useState } from "react";

function contentWidth(node: HTMLElement): number {
  const style = getComputedStyle(node);
  const padding = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight);
  return Math.round(node.clientWidth - (Number.isNaN(padding) ? 0 : padding));
}

export function useElementWidth<T extends HTMLElement>(
  sync = false,
): readonly [(node: T | null) => void, number] {
  const [width, setWidth] = useState(0);
  const ref = useCallback(
    (node: T | null) => {
      if (node === null) return;
      setWidth(contentWidth(node));
      const observer = new ResizeObserver(([entry]) => {
        if (entry === undefined) return;
        const next = Math.round(entry.contentRect.width);
        if (sync) flushSync(() => setWidth(next));
        else setWidth(next);
      });
      observer.observe(node);
      return () => observer.disconnect();
    },
    [sync],
  );
  return [ref, width] as const;
}

const CLIP_SLACK_PX = 1;

function hidden(element: HTMLElement): boolean {
  const style = getComputedStyle(element);
  return style.position === "absolute" && (style.clipPath !== "none" || style.clip !== "auto");
}

function cut(element: Element): boolean {
  if (!(element instanceof HTMLElement) || hidden(element)) return false;
  if (element.scrollWidth > element.clientWidth + CLIP_SLACK_PX) return true;
  return (
    element.style.webkitLineClamp !== "" &&
    element.scrollHeight > element.clientHeight + CLIP_SLACK_PX
  );
}

function isClipped(node: Element): boolean {
  return [node, ...node.querySelectorAll("*")].some(cut);
}

export function useClipped<T extends HTMLElement>(): readonly [(node: T | null) => void, boolean] {
  const [clipped, setClipped] = useState(false);
  const ref = useCallback((node: T | null) => {
    if (node === null) return;
    const check = () => setClipped(isClipped(node));
    check();
    const observer = new ResizeObserver(check);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, clipped] as const;
}
