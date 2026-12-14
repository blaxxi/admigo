import { useNavigate, useSearch } from "@tanstack/react-router";
import { useCallback } from "react";

export function useSearchState(
  name: string,
): readonly [string | undefined, (value: string | undefined) => void] {
  const search: Readonly<Record<string, unknown>> = useSearch({ strict: false });
  const navigate = useNavigate();
  const raw = search[name];
  const value = typeof raw === "string" ? raw : typeof raw === "number" ? String(raw) : undefined;
  const set = useCallback(
    (next: string | undefined) =>
      void navigate({
        to: ".",
        replace: true,
        search: (previous: Readonly<Record<string, unknown>>) => {
          const rest = Object.fromEntries(Object.entries(previous).filter(([key]) => key !== name));
          return next === undefined || next === "" ? rest : { ...rest, [name]: next };
        },
      }),
    [navigate, name],
  );
  return [value, set];
}
