import type { Admin } from "@admigo/core";
import { createContext, use, useCallback, useMemo } from "react";
import { pictureUrl, webUrl } from "@/shared/lib";
import type { ReactElement, ReactNode } from "react";

export interface Session {
  readonly onUnauthorized?: () => void;
}

interface AdminContextValue {
  readonly admin: Admin;
  readonly session: Session;
}

const AdminContext = createContext<AdminContextValue | undefined>(undefined);

export function AdminProvider({
  admin,
  onUnauthorized,
  children,
}: {
  readonly admin: Admin;
  readonly onUnauthorized?: () => void;
  readonly children: ReactNode;
}): ReactElement {
  const value = useMemo(() => ({ admin, session: { onUnauthorized } }), [admin, onUnauthorized]);
  return <AdminContext value={value}>{children}</AdminContext>;
}

function useAdminContext(): AdminContextValue {
  const value = use(AdminContext);
  if (value === undefined) {
    throw new Error("AdminProvider is missing above this component.");
  }
  return value;
}

export function useAdmin(): Admin {
  return useAdminContext().admin;
}

export function useSession(): Session {
  return useAdminContext().session;
}

export function useApiOrigin(): string | undefined {
  const base = use(AdminContext)?.admin.config.dataSource.baseUrl;
  return base === undefined ? undefined : webUrl(base, globalThis.location.href)?.origin;
}

export function usePictureUrl(): (src: string) => string {
  const origin = useApiOrigin();
  return useCallback((src: string) => pictureUrl(src, origin), [origin]);
}
