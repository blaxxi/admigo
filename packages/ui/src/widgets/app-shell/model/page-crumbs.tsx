import { isRecord } from "@admigo/core/primitives";
import { useQueries } from "@tanstack/react-query";
import { createContext, use, useEffect, useMemo, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { recordQuery, useIdName, useRecordFace } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import type { PageCrumb } from "@/shared/config";
import type { Crumb } from "./crumbs";

export type { PageCrumb } from "@/shared/config";

interface PageCrumbsState {
  readonly crumbs: readonly Crumb[];
  readonly set: (crumbs: readonly Crumb[] | undefined) => void;
  readonly title: string | undefined;
  readonly setTitle: (title: string | undefined) => void;
}

const NONE: readonly Crumb[] = [];
const PageCrumbsContext = createContext<PageCrumbsState | undefined>(undefined);

export function PageCrumbsProvider({ children }: { readonly children: ReactNode }): ReactElement {
  const [crumbs, setCrumbs] = useState<readonly Crumb[]>(NONE);
  const [title, setTitle] = useState<string | undefined>(undefined);
  const value = useMemo(
    () => ({
      crumbs,
      set: (next: readonly Crumb[] | undefined) => setCrumbs(next ?? NONE),
      title,
      setTitle,
    }),
    [crumbs, title],
  );
  return <PageCrumbsContext value={value}>{children}</PageCrumbsContext>;
}

export function usePageCrumbTrail(): readonly Crumb[] {
  return use(PageCrumbsContext)?.crumbs ?? NONE;
}

export function usePageTitleOverride(): string | undefined {
  return use(PageCrumbsContext)?.title;
}

export function usePageTitle(title: string | undefined): void {
  const setTitle = use(PageCrumbsContext)?.setTitle;
  useEffect(() => {
    setTitle?.(title);
    return () => setTitle?.(undefined);
  }, [setTitle, title]);
}

export function usePageCrumbs(crumbs: readonly PageCrumb[]): void {
  const admin = useAdmin();
  const face = useRecordFace();
  const idName = useIdName();
  const set = use(PageCrumbsContext)?.set;
  const handleOf = (name: string) => admin.findResource(name);
  const records = useQueries({
    queries: crumbs.flatMap((crumb) => {
      if (!("resource" in crumb) || crumb.id === undefined) return [];
      const handle = handleOf(crumb.resource);
      return handle === undefined ? [] : [recordQuery(handle, crumb.id)];
    }),
  });
  const fetched = (crumb: PageCrumb) =>
    "resource" in crumb && crumb.id !== undefined && handleOf(crumb.resource) !== undefined;
  const loadedAt = crumbs.map((_crumb, index) => crumbs.slice(0, index).filter(fetched).length);
  const trail = crumbs.flatMap((crumb, index): Crumb[] => {
    if (!("resource" in crumb)) {
      return [
        {
          kind: "page",
          key: `${String(index)}:${crumb.label}`,
          label: crumb.label,
          ...(crumb.to === undefined ? {} : { to: crumb.to }),
        },
      ];
    }
    const handle = handleOf(crumb.resource);
    if (handle === undefined) return [];
    if (crumb.id === undefined) return [{ kind: "resource", def: handle.def }];
    const loaded = records[loadedAt[index] ?? 0]?.data;
    const id = String(crumb.id);
    const name =
      (isRecord(loaded) ? face(handle.def, loaded).title : undefined) ?? idName(handle.def, id);
    return [{ kind: "ancestor", def: handle.def, id, name }];
  });
  const signature = JSON.stringify(
    trail.map((crumb) =>
      crumb.kind === "page"
        ? [crumb.key, crumb.to]
        : crumb.kind === "ancestor"
          ? [crumb.def.name, crumb.id, crumb.name]
          : crumb.kind === "resource"
            ? [crumb.def.name]
            : [crumb.kind],
    ),
  );
  const [stable, setStable] = useState({ signature, trail });
  if (stable.signature !== signature) setStable({ signature, trail });
  useEffect(() => {
    set?.(stable.trail);
    return () => set?.(undefined);
  }, [set, stable]);
}
