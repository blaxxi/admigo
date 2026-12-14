import type { Style } from "@dicebear/core";
import { useEffect, useState } from "react";

const portraits = new Map<string, string>();
let style: Promise<Style> | undefined;

function loadStyle(): Promise<Style> {
  style ??= Promise.all([
    import("@dicebear/core"),
    import("@dicebear/styles/notionists.json"),
  ]).then(([core, definition]) => new core.Style(definition.default));
  return style;
}

async function draw(seed: string): Promise<string> {
  const { Avatar } = await import("@dicebear/core");
  const portrait = new Avatar(await loadStyle(), { seed, gestureProbability: 0 }).toDataUri();
  portraits.set(seed, portrait);
  return portrait;
}

interface Drawn {
  readonly seed: string;
  readonly uri: string;
}

export function usePortrait(seed: string | undefined): string | undefined {
  const [drawn, setDrawn] = useState<Drawn | undefined>(undefined);
  const cached = seed === undefined ? undefined : portraits.get(seed);
  useEffect(() => {
    if (seed === undefined || portraits.has(seed)) return undefined;
    let live = true;
    draw(seed).then(
      (uri) => live && setDrawn({ seed, uri }),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [seed]);
  if (cached !== undefined) return cached;
  return drawn !== undefined && drawn.seed === seed ? drawn.uri : undefined;
}
