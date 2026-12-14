const PEEK_MIN_PX = 400;
const PEEK_MAX_PX = 480;
const LIST_MIN_PX = 640;

export type PeekPlacement = "dock" | "overlay";

export function peekWidth(width: number): number {
  return Math.max(PEEK_MIN_PX, Math.min(PEEK_MAX_PX, width / 2));
}

export function peekPlacement(width: number, side: number): PeekPlacement {
  return width - side - peekWidth(width) >= LIST_MIN_PX ? "dock" : "overlay";
}
