import { useEffect, useRef, useState } from "react";

export interface DelayedVisibilityOptions {
  readonly delayMs?: number;
  readonly minMs?: number;
}

const DEFAULT_DELAY_MS = 150;
const DEFAULT_MIN_MS = 300;

export function useDelayedVisibility(
  active: boolean,
  { delayMs = DEFAULT_DELAY_MS, minMs = DEFAULT_MIN_MS }: DelayedVisibilityOptions = {},
): boolean {
  const [visible, setVisible] = useState(false);
  const shownAt = useRef(0);

  useEffect(() => {
    if (active === visible) return;
    const wait = active ? delayMs : Math.max(0, shownAt.current + minMs - Date.now());
    const timer = setTimeout(() => {
      shownAt.current = Date.now();
      setVisible(active);
    }, wait);
    return () => clearTimeout(timer);
  }, [active, visible, delayMs, minMs]);

  return visible;
}
