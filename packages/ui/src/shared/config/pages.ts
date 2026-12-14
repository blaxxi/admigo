import type { ReactNode } from "react";

export interface PageNav {
  readonly path: string;
  readonly label?: string;
  readonly icon?: ReactNode;
  readonly roles?: readonly string[];
}

export type NavBadgeCount = string | readonly string[] | ((data: unknown) => number | undefined);

export interface NavBadgeSource {
  readonly operation: string;
  readonly query?: Readonly<Record<string, unknown>>;
  readonly interval?: number | false;
  readonly counts: Readonly<Record<string, NavBadgeCount>>;
  readonly describe?: Readonly<Record<string, (count: number) => string>>;
}

export function reachablePages(
  pages: readonly PageNav[] | undefined,
  role?: string,
): readonly PageNav[] {
  return (pages ?? []).filter(
    (page) =>
      !page.path.includes("$") &&
      (page.roles === undefined || (role !== undefined && page.roles.includes(role))),
  );
}

export function navigablePages(
  pages: readonly PageNav[] | undefined,
  role?: string,
): readonly PageNav[] {
  return reachablePages(pages, role).filter((page) => page.label !== undefined);
}
