import type { Admin, AdminResource, FieldDef } from "@admigo/core";
import { Fragment, useMemo } from "react";
import type { ReactElement } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  actionPermission,
  Denied,
  LinkAnchor,
  namedIcon,
  useLinkTarget,
  usePermissions,
} from "@/entities/resource";
import type { ResolveLink } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { useSettings } from "@/shared/config";
import type { CellLink } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import { Button } from "@/shared/ui/shadcn";
import { actionsAt } from "../model/placement";
import type { PlacedAction } from "../model/placement";
import { useActionLauncher } from "./action-launcher";

type Row = Readonly<Record<string, unknown>>;

export function useCellActionIds(resource: AdminResource): ReadonlySet<string> {
  const { fields } = useSettings();
  const own = fields?.[resource.def.name] ?? {};
  return new Set(Object.values(own).flatMap((display) => display.actions ?? []));
}

function cellActionsAt(
  admin: Admin,
  resource: AdminResource,
  wanted: readonly string[] | undefined,
  record: Row,
): readonly PlacedAction[] {
  if (wanted === undefined) return [];
  return actionsAt(admin, resource, "row", record)
    .filter((item) => wanted.includes(item.action.operationId))
    .toSorted(
      (a, b) => wanted.indexOf(a.action.operationId) - wanted.indexOf(b.action.operationId),
    );
}

const CELL_LINK =
  "inline-flex items-center gap-0.5 whitespace-nowrap rounded-sm underline decoration-text-tertiary underline-offset-2 outline-none transition-colors duration-instant hover:text-text-strong hover:decoration-current focus-visible:focus-inset";

function cellLinksAt(
  resolve: ResolveLink,
  links: readonly CellLink[] | undefined,
  record: Row,
): readonly { readonly link: CellLink; readonly target: NonNullable<ReturnType<ResolveLink>> }[] {
  return (links ?? []).flatMap((link) => {
    const target = resolve(link, record);
    return target === undefined ? [] : [{ link, target }];
  });
}

export function useCellActionLabels(
  resource: AdminResource,
): ((field: string, row: Row) => readonly string[]) | undefined {
  const admin = useAdmin();
  const label = useLabel();
  const resolve = useLinkTarget();
  const { fields } = useSettings();
  const own = fields?.[resource.def.name];
  return useMemo(() => {
    if (
      own === undefined ||
      !Object.values(own).some(
        (display) => display.actions !== undefined || display.links !== undefined,
      )
    )
      return undefined;
    return (field: string, row: Row) => [
      ...cellLinksAt(resolve, own[field]?.links, row).map(({ link }) => link.label),
      ...cellActionsAt(admin, resource, own[field]?.actions, row).map((item) =>
        label.operation(item.action),
      ),
    ];
  }, [admin, resource, own, label, resolve]);
}

export function CellActions({
  resource,
  field,
  id,
  record,
  parent,
  tabbable = true,
}: {
  readonly resource: AdminResource;
  readonly field: FieldDef;
  readonly id: string;
  readonly record: Row;
  readonly parent?: Readonly<Record<string, string>>;
  readonly tabbable?: boolean;
}): ReactElement | null {
  const admin = useAdmin();
  const label = useLabel();
  const { fields } = useSettings();
  const launcher = useActionLauncher(resource);
  const permissions = usePermissions(resource);
  const resolve = useLinkTarget();
  const display = fields?.[resource.def.name]?.[field.name];
  const placed = cellActionsAt(admin, resource, display?.actions, record);
  const links = cellLinksAt(resolve, display?.links, record);
  const icon = namedIcon(display?.icon);
  if (placed.length === 0 && links.length === 0) return null;
  return (
    <span data-slot="cell-action-group" className="flex shrink-0 items-center gap-1">
      {links.length === 0 ? null : (
        <span data-slot="cell-links" className="flex items-center gap-3">
          {links.map(({ link, target }) => (
            <LinkAnchor
              key={link.label}
              target={target}
              slot="cell-link"
              tabIndex={tabbable ? undefined : -1}
              className={CELL_LINK}
            >
              {link.label}
            </LinkAnchor>
          ))}
        </span>
      )}
      {placed.map((item) => {
        const permission = actionPermission(permissions, item.action.operationId);
        const reason = permission.allowed ? item.disabledReason : permission.reason;
        const button = (
          <Button
            variant="outline"
            size="xs"
            tabIndex={tabbable ? undefined : -1}
            disabled={launcher.running || item.disabled || !permission.allowed}
            onClick={(event) => {
              event.stopPropagation();
              launcher.launch(item, {
                kind: "record",
                id,
                record,
                ...(parent === undefined ? {} : { parent }),
              });
            }}
          >
            {icon === undefined ? null : (
              <HugeiconsIcon icon={icon} strokeWidth={1.5} data-icon="inline-start" />
            )}
            {label.operation(item.action)}
          </Button>
        );
        const key = `${item.action.operationId}:${item.action.label}`;
        return reason === undefined ? (
          <Fragment key={key}>{button}</Fragment>
        ) : (
          <Denied key={key} reason={reason}>
            {button}
          </Denied>
        );
      })}
      {launcher.dialog}
    </span>
  );
}
