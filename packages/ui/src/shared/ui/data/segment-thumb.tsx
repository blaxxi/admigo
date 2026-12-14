import { cn } from "cn";
import { useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, ReactElement } from "react";

const SELECTED =
  '[aria-pressed="true"], [aria-checked="true"], [aria-current="page"], [data-here="true"]';
const WATCHED = ["aria-pressed", "aria-checked", "aria-current", "data-here"];

export interface SegmentThumbProps {
  readonly className?: string;
  readonly slot?: string;
  readonly watch?: unknown;
}

function placeOf(frame: HTMLElement, active: Element): CSSProperties {
  const outer = frame.getBoundingClientRect();
  const inner = active.getBoundingClientRect();
  const style = getComputedStyle(frame);
  const scale = frame.offsetWidth === 0 ? 1 : outer.width / frame.offsetWidth;
  const x =
    style.direction === "rtl"
      ? (inner.right - outer.right) / scale + Number.parseFloat(style.borderRightWidth)
      : (inner.left - outer.left) / scale - Number.parseFloat(style.borderLeftWidth);
  const y =
    (inner.top - outer.top) / scale - Number.parseFloat(style.borderTopWidth) + frame.scrollTop;
  return {
    inlineSize: inner.width / scale,
    blockSize: inner.height / scale,
    transform: `translate(${x}px, ${y}px)`,
  };
}

export function SegmentThumb({
  className,
  slot = "segment-thumb",
  watch,
}: SegmentThumbProps): ReactElement {
  const self = useRef<HTMLSpanElement>(null);
  const [place, setPlace] = useState<CSSProperties | undefined>(undefined);
  useLayoutEffect(() => {
    const frame = self.current?.parentElement;
    if (frame === null || frame === undefined) return undefined;
    const resize = new ResizeObserver(() => measure());
    const measure = () => {
      const active = [...frame.querySelectorAll(SELECTED)].at(-1);
      setPlace(active === undefined ? undefined : placeOf(frame, active));
    };
    const track = () => {
      resize.disconnect();
      resize.observe(frame);
      for (const child of frame.children) if (child !== self.current) resize.observe(child);
      measure();
    };
    track();
    const mutation = new MutationObserver(track);
    mutation.observe(frame, { subtree: true, childList: true, attributeFilter: WATCHED });
    return () => {
      resize.disconnect();
      mutation.disconnect();
    };
  }, [watch]);
  return (
    <span
      ref={self}
      aria-hidden
      data-slot={slot}
      hidden={place === undefined}
      style={place}
      className={cn(
        "pointer-events-none absolute inset-s-0 top-0 transition-[transform,inline-size,block-size] duration-base ease-out motion-reduce:transition-none",
        className,
      )}
    />
  );
}
