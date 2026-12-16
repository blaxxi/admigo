import { Image01Icon, UserIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { createContext, use, useLayoutEffect, useState } from "react";
import type { ReactElement } from "react";
import { entityHue } from "@/shared/lib/entity-hue";
import { usePortrait } from "@/shared/lib/portrait";
import { usePictureUrl } from "@/shared/api";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/ui/shadcn/avatar";

export type AvatarShape = "person" | "thing";
export type AvatarSize = 16 | 20 | 24 | 28 | 32 | 40 | 48;
export type AvatarFallbackKind = "initials" | "illustration" | "icon";
export type AvatarFit = "contain" | "cover";

export interface EntityAvatarProps {
  readonly name: string;
  readonly hueKey: string;
  readonly shape: AvatarShape;
  readonly size?: AvatarSize;
  readonly src?: string;
  readonly portrait?: boolean;
  readonly fit?: AvatarFit;
  readonly className?: string;
}

const FallbackContext = createContext<AvatarFallbackKind>("initials");

export const AvatarFallbackProvider = FallbackContext;

interface SizeSpec {
  readonly box: string;
  readonly text: string;
  readonly thing: string;
  readonly icon: string;
}

const SIZES: Readonly<Record<AvatarSize, SizeSpec>> = {
  16: {
    box: "size-4",
    text: "text-2xs/4",
    thing: "rounded-[min(var(--radius-xs),4px)]",
    icon: "size-3",
  },
  20: {
    box: "size-5",
    text: "text-2xs/5",
    thing: "rounded-[min(var(--radius-sm),5px)]",
    icon: "size-3",
  },
  24: {
    box: "size-6",
    text: "text-xs/6",
    thing: "rounded-[min(var(--radius-sm),6px)]",
    icon: "size-3.5",
  },
  28: {
    box: "size-7",
    text: "text-xs/7",
    thing: "rounded-[min(var(--radius-md),7px)]",
    icon: "size-4",
  },
  32: {
    box: "size-8",
    text: "text-sm/8",
    thing: "rounded-[min(var(--radius-md),8px)]",
    icon: "size-4",
  },
  40: {
    box: "size-10",
    text: "text-sm/10",
    thing: "rounded-[min(var(--radius-lg),10px)]",
    icon: "size-4",
  },
  48: {
    box: "size-12",
    text: "text-base/12",
    thing: "rounded-[min(var(--radius-lg),12px)]",
    icon: "size-5",
  },
};

const PERSON = "rounded-[50%]";

const WORD = /\p{L}[\p{L}\p{M}]*|\p{N}+/gu;
const ABBREVIATION = /\.$/;
const LETTER = /\p{L}/u;
const GENERATION = /^[IVX]+$/;
const MAX_INITIALS = 2;
const SHOWN_INITIALS = 1;

function nameWords(name: string): string[] {
  const tokens = name.split(/\s+/).filter((token) => token !== "");
  const kept = tokens.filter((token) => !ABBREVIATION.test(token) && !GENERATION.test(token));
  const words = (kept.length === 0 ? tokens : kept).join(" ").match(WORD) ?? [];
  return words.filter((word) => LETTER.test(word));
}

const MARKS = /\p{Mn}/gu;
const MARGIN_SHARE = 0.1;
const CAP_SAMPLE = "H";
const RULER_PX = 400;
const RULER_ORIGIN_X = RULER_PX / 2;
const RULER_BASELINE = RULER_PX * 1.25;
const RULER_SIDE = RULER_PX * 2;
const INKED_ALPHA = 128;
const fitting = new Map<string, boolean>();
let ruler: CanvasRenderingContext2D | null | undefined;

interface Ink {
  readonly left: number;
  readonly right: number;
  readonly above: number;
  readonly below: number;
}

function inkOf(context: CanvasRenderingContext2D, text: string): Ink {
  context.clearRect(0, 0, RULER_SIDE, RULER_SIDE);
  context.fillText(text, RULER_ORIGIN_X, RULER_BASELINE);
  const { data } = context.getImageData(0, 0, RULER_SIDE, RULER_SIDE);
  let [minX, maxX, minY, maxY] = [RULER_SIDE, -1, RULER_SIDE, -1];
  for (let y = 0; y < RULER_SIDE; y += 1) {
    for (let x = 0; x < RULER_SIDE; x += 1) {
      if ((data[(y * RULER_SIDE + x) * 4 + 3] ?? 0) < INKED_ALPHA) continue;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  return {
    left: RULER_ORIGIN_X - minX,
    right: maxX + 1 - RULER_ORIGIN_X,
    above: RULER_BASELINE - minY,
    below: maxY + 1 - RULER_BASELINE,
  };
}

function rulerContext(): CanvasRenderingContext2D | null {
  if (ruler !== undefined) return ruler;
  const canvas = document.createElement("canvas");
  canvas.width = RULER_SIDE;
  canvas.height = RULER_SIDE;
  ruler = canvas.getContext("2d", { willReadFrequently: true });
  return ruler;
}

function initialFits(
  initial: string,
  size: AvatarSize,
  shape: AvatarShape,
  style: CSSStyleDeclaration,
): boolean {
  const key = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}|${String(size)}|${shape}|${initial}`;
  const known = fitting.get(key);
  if (known !== undefined) return known;
  const context = rulerContext();
  if (context === null) return true;
  context.font = `${style.fontWeight} ${String(RULER_PX)}px ${style.fontFamily}`;
  const halfCap = inkOf(context, CAP_SAMPLE).above / 2;
  const ink = inkOf(context, initial);
  const halfAdvance = context.measureText(initial).width / 2;
  const across = Math.max(halfAdvance + ink.left, ink.right - halfAdvance);
  const down = Math.max(ink.above - halfCap, ink.below + halfCap);
  const room = ((size / 2 - size * MARGIN_SHARE) * RULER_PX) / Number.parseFloat(style.fontSize);
  const fits =
    shape === "person" ? Math.hypot(across, down) <= room : Math.max(across, down) <= room;
  if (document.fonts.status === "loaded") fitting.set(key, fits);
  return fits;
}

function useInitialFits(
  element: HTMLElement | null,
  initial: string,
  size: AvatarSize,
  shape: AvatarShape,
): boolean {
  const [fits, setFits] = useState(true);
  useLayoutEffect(() => {
    if (element === null || initial === "") return;
    let live = true;
    const measure = () => {
      if (live) setFits(initialFits(initial, size, shape, getComputedStyle(element)));
    };
    measure();
    void document.fonts.ready.then(measure);
    return () => {
      live = false;
    };
  }, [element, initial, size, shape]);
  return fits;
}

export function initials(name: string, max: number = MAX_INITIALS): string {
  const words = nameWords(name);
  const picked = max >= MAX_INITIALS && words.length > max ? [words[0], words.at(-1)] : words;
  return picked
    .slice(0, max)
    .map((word) => Array.from(word ?? "")[0] ?? "")
    .join("")
    .normalize("NFD")
    .replaceAll(MARKS, "")
    .normalize("NFC")
    .toLocaleUpperCase();
}

export function EntityAvatar({
  name,
  hueKey,
  shape,
  size = 20,
  src,
  portrait = true,
  fit,
  className,
}: EntityAvatarProps): ReactElement {
  const fallback = use(FallbackContext);
  const spec = SIZES[size];
  const drawn = usePortrait(
    shape === "person" && portrait && fallback === "illustration" && src === undefined
      ? hueKey
      : undefined,
  );
  const resolve = usePictureUrl();
  const image = src === undefined ? drawn : resolve(src);
  const initial = initials(name, SHOWN_INITIALS);
  const [face, setFace] = useState<HTMLElement | null>(null);
  const fits = useInitialFits(face, initial, size, shape);
  const radius = shape === "person" ? PERSON : spec.thing;
  return (
    <Avatar
      aria-hidden
      data-hue={entityHue(hueKey)}
      data-shape={shape}
      className={cn(
        "overflow-hidden bg-hue-bg shadow-edge after:hidden",
        drawn !== undefined && src === undefined && "dark:bg-hue-fg",
        spec.box,
        radius,
        className,
      )}
    >
      {image === undefined ? null : (
        <AvatarImage
          src={image}
          alt=""
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          className={cn(
            "dark:brightness-90",
            (fit ?? (shape === "person" ? "cover" : "contain")) === "cover"
              ? "object-cover"
              : "bg-fill-subtle object-contain",
            radius,
          )}
        />
      )}
      <AvatarFallback
        ref={setFace}
        className={cn("overflow-hidden bg-hue-fill font-medium text-hue-ink", spec.text, radius)}
      >
        {fallback === "icon" || !fits || initial === "" ? (
          <HugeiconsIcon
            icon={shape === "person" ? UserIcon : Image01Icon}
            strokeWidth={1.5}
            className={spec.icon}
          />
        ) : (
          <span className="[text-box:trim-both_cap_alphabetic]">{initial}</span>
        )}
      </AvatarFallback>
    </Avatar>
  );
}
