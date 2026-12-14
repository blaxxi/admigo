import type { AdminResource } from "@admigo/core";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { rowKey, useLinkTarget } from "@/entities/resource";
import type { LinkTarget } from "@/entities/resource";
import { ROUTE_PATHS, useSettings } from "@/shared/config";
import { leaveTo } from "@/shared/lib";

type Row = Readonly<Record<string, unknown>>;

export interface ListOpening {
  readonly linked: boolean;
  readonly canOpen: boolean;
  readonly canPreview: boolean;
  readonly openAt: (id: string) => void;
  readonly rowHref: ((row: Row) => string | undefined) | undefined;
}

export function useListOpening(resource: AdminResource, rows: readonly Row[]): ListOpening {
  const navigate = useNavigate();
  const router = useRouter();
  const { def } = resource;
  const opensAt = useSettings().lists?.[def.name]?.open;
  const resolveLink = useLinkTarget();
  const targetOf = (row: Row): LinkTarget | undefined =>
    opensAt === undefined ? undefined : resolveLink(opensAt, row);
  const hrefOf = (target: LinkTarget): string =>
    target.kind === "href"
      ? target.href
      : router.buildLocation({
          to: target.to,
          ...(target.params === undefined ? {} : { params: target.params }),
          search: target.search,
        }).href;
  const canOpen = def.operations.get && opensAt === undefined;
  return {
    linked: opensAt !== undefined,
    canOpen,
    canPreview: (def.operations.get || def.operations.list) && opensAt === undefined,
    openAt: (id) => {
      const row = rows.find((candidate) => rowKey(def, candidate) === id);
      const target = row === undefined ? undefined : targetOf(row);
      if (target === undefined) return;
      if (target.kind === "href") leaveTo(target.href);
      else
        void navigate({
          to: target.to,
          ...(target.params === undefined ? {} : { params: target.params }),
          search: target.search,
        });
    },
    rowHref:
      opensAt !== undefined
        ? (row) => {
            const target = targetOf(row);
            return target === undefined ? undefined : hrefOf(target);
          }
        : canOpen
          ? (row) =>
              router.buildLocation({
                to: ROUTE_PATHS.record,
                params: { resource: def.name, id: rowKey(def, row) },
              }).href
          : undefined,
  };
}
