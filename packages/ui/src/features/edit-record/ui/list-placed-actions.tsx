import type { AdminResource, Id, Query } from "@admigo/core";
import type { ReactElement } from "react";
import { useAdmin } from "@/shared/api";
import { useLabel } from "@/shared/i18n";
import { Denied } from "@/entities/resource";
import { Button, DropdownMenuItem, Spinner } from "@/shared/ui/shadcn";
import { useJobRunning } from "../model/jobs";
import { actionsAt, groupByMenu, isGroup } from "../model/placement";
import { PARENT_KEY } from "../model/invoke-input";
import type { ActionTarget, ListHolder } from "../model/invoke-input";
import type { PlacedAction } from "../model/placement";
import { useActionLauncher } from "./action-launcher";
import { ActionMenuButton, ActionSubmenu } from "./action-menu";
import type { ActionLauncher } from "./action-launcher";

function ListActionButton({
  placed,
  launcher,
  target,
}: {
  readonly placed: PlacedAction;
  readonly launcher: ActionLauncher;
  readonly target: ActionTarget;
}): ReactElement {
  const label = useLabel();
  const busy = useJobRunning(placed.operation.id);
  const button = (
    <Button
      variant="ghost"
      size="sm"
      disabled={busy || launcher.running || placed.disabled}
      aria-busy={busy || undefined}
      onClick={() => launcher.launch(placed, target)}
    >
      {busy ? <Spinner aria-hidden role={undefined} aria-label={undefined} /> : null}
      {label.operation(placed.action)}
    </Button>
  );
  return placed.disabled && placed.disabledReason !== undefined ? (
    <Denied reason={placed.disabledReason}>{button}</Denied>
  ) : (
    button
  );
}

function ListActionItem({
  placed,
  launcher,
  target,
}: {
  readonly placed: PlacedAction;
  readonly launcher: ActionLauncher;
  readonly target: ActionTarget;
}): ReactElement {
  const label = useLabel();
  const busy = useJobRunning(placed.operation.id);
  return (
    <DropdownMenuItem
      disabled={busy || launcher.running || placed.disabled}
      onClick={() => launcher.launch(placed, target)}
    >
      {busy ? <Spinner aria-hidden role={undefined} aria-label={undefined} /> : null}
      {label.operation(placed.action)}
    </DropdownMenuItem>
  );
}

export interface ListPlacement {
  readonly placed: readonly PlacedAction[];
  readonly launcher: ActionLauncher;
  readonly target: ActionTarget;
}

export function useListPlacement(
  resource: AdminResource,
  filters: Query["filters"] = [],
  parent?: Readonly<Record<string, Id>>,
  holder?: ListHolder,
): ListPlacement {
  const admin = useAdmin();
  const launcher = useActionLauncher(resource);
  const held = holder?.record;
  return {
    placed: actionsAt(admin, resource, "list", held === undefined ? {} : { [PARENT_KEY]: held }),
    launcher,
    target: {
      kind: "list",
      filters,
      ...(parent === undefined ? {} : { parent }),
      ...(holder === undefined ? {} : { holder }),
    },
  };
}

export function ListPlacedActions({
  placement,
  as = "buttons",
  className,
}: {
  readonly placement: ListPlacement;
  readonly as?: "buttons" | "menu";
  readonly className?: string;
}): ReactElement | null {
  const { placed, launcher, target } = placement;
  if (placed.length === 0) return null;
  const pick = (item: PlacedAction) => launcher.launch(item, target);
  const blocked = () => launcher.running;
  const entries = groupByMenu(placed);
  if (as === "menu") {
    return (
      <>
        {entries.map((entry) =>
          isGroup(entry) ? (
            <ActionSubmenu key={entry.menu} group={entry} blocked={blocked} onPick={pick} />
          ) : (
            <ListActionItem
              key={`${entry.operation.id}:${entry.action.label}`}
              placed={entry}
              launcher={launcher}
              target={target}
            />
          ),
        )}
      </>
    );
  }
  return (
    <span className={className}>
      {entries.map((entry) =>
        isGroup(entry) ? (
          <ActionMenuButton
            key={entry.menu}
            group={entry}
            variant="ghost"
            blocked={blocked}
            onPick={pick}
          />
        ) : (
          <ListActionButton
            key={`${entry.operation.id}:${entry.action.label}`}
            placed={entry}
            launcher={launcher}
            target={target}
          />
        ),
      )}
    </span>
  );
}
