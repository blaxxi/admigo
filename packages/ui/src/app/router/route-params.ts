import { useParams } from "@tanstack/react-router";

export function useRouteParams(): Readonly<Record<string, string>> {
  const params: Readonly<Record<string, unknown>> = useParams({ strict: false });
  return Object.fromEntries(
    Object.entries(params).flatMap(([name, value]) =>
      typeof value === "string" ? [[name, value]] : [],
    ),
  );
}
