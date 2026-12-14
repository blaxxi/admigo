import { useLocation, useNavigate, useSearch } from "@tanstack/react-router";
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { parsePeriod, periodSearch, readStored, writeStored } from "@/shared/lib";
import type { PeriodChoice, PeriodDefaults } from "@/shared/lib";

const PERIOD_KEYS: readonly string[] = ["period", "from", "to", "compare"];
const REMEMBER_KEY = "admigo:period:";

type Search = Readonly<Record<string, unknown>>;

function withoutPeriod(search: Search): Search {
  return Object.fromEntries(Object.entries(search).filter(([key]) => !PERIOD_KEYS.includes(key)));
}

function rememberedPeriod(key: string): Search | undefined {
  const stored = readStored(key);
  if (stored === undefined || stored === "") return undefined;
  return Object.fromEntries(
    [...new URLSearchParams(stored)].filter(([name]) => PERIOD_KEYS.includes(name)),
  );
}

function periodParams(search: Search): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(search))
    if (typeof value === "string") params.set(name, value);
  return params.toString();
}

export function usePeriodSearch(
  defaults: PeriodDefaults,
  remember = false,
): readonly [PeriodChoice, (choice: PeriodChoice) => void] {
  const search: Search = useSearch({ strict: false });
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const key = `${REMEMBER_KEY}${pathname}`;
  const { preset, compare, presets } = defaults;
  const stable = useMemo(
    (): PeriodDefaults => ({ preset, compare, presets }),
    [preset, compare, presets],
  );
  const named = PERIOD_KEYS.some((name) => search[name] !== undefined);
  const restored = useRef(false);
  useLayoutEffect(() => {
    if (!remember || restored.current) return;
    restored.current = true;
    const stored = named ? undefined : rememberedPeriod(key);
    if (stored === undefined) return;
    void navigate({
      to: ".",
      replace: true,
      search: (previous: Search) => ({ ...withoutPeriod(previous), ...stored }),
    });
  }, [remember, named, key, navigate]);
  const choice = useMemo(() => parsePeriod(search, stable), [search, stable]);
  const write = useCallback(
    (next: PeriodChoice) => {
      const written = periodSearch(next, stable);
      if (remember) writeStored(key, periodParams(written));
      void navigate({
        to: ".",
        replace: true,
        search: (previous: Search) => ({ ...withoutPeriod(previous), ...written }),
      });
    },
    [navigate, stable, remember, key],
  );
  return [choice, write];
}
