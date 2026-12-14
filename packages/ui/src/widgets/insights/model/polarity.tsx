import { createContext, use, useCallback } from "react";
import { useSettings } from "@/shared/config";
import type { MetricPolarity } from "@/shared/config";

type PolarityMap = Readonly<Record<string, MetricPolarity>>;

const NONE: PolarityMap = {};
const PolarityContext = createContext<PolarityMap>(NONE);

export const PolarityProvider = PolarityContext;

export function useOwnPolarities(own: PolarityMap | undefined): PolarityMap {
  const { polarity } = useSettings();
  const outer = use(PolarityContext);
  return own === undefined ? outer : { ...(polarity ?? NONE), ...outer, ...own };
}

export function usePolarity(): (
  name: string | undefined,
  own?: MetricPolarity,
  fallback?: MetricPolarity,
) => MetricPolarity {
  const { polarity } = useSettings();
  const scoped = use(PolarityContext);
  return useCallback(
    (name, own, fallback = "up-good") =>
      own ?? (name === undefined ? undefined : (scoped[name] ?? polarity?.[name])) ?? fallback,
    [scoped, polarity],
  );
}
