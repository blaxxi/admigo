import { isRecord } from "@admigo/core/primitives";
import type { AdminResource } from "@admigo/core";
import { useEffect, useEffectEvent, useRef } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useRecord, actionPermission, usePermissions } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { itemAction, itemTarget, placedFor } from "../model/item-target";
import type { ActionTarget } from "../model/invoke-input";
import { actionsAt } from "../model/placement";
import type { PlacedAction } from "../model/placement";
import { useActionLauncher } from "./action-launcher";
import { useAddItemText, useCatalogWords } from "./embedded-items";

const RECORD_PLACEMENTS = ["detail", "menu", "row"] as const;

export function RecordActionOpener({
  resource,
  id,
  operationId,
  item,
  onLaunched,
  onClosed,
}: {
  readonly resource: AdminResource;
  readonly id: string;
  readonly operationId: string;
  readonly item?: string;
  readonly onLaunched?: () => void;
  readonly onClosed?: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const admin = useAdmin();
  const launcher = useActionLauncher(resource);
  const permissions = usePermissions(resource);
  const { record } = useRecord(resource, id);
  const launched = useRef(false);
  const row = isRecord(record) ? record : undefined;
  const operation = admin.config.operations.find((candidate) => candidate.id === operationId);
  const nested =
    row === undefined || item === undefined || operation === undefined
      ? undefined
      : itemAction(resource.def.fields, row, operationId, item);
  const labels = { update: t(($) => $.record.edit), delete: t(($) => $.record.delete) };
  const words = useCatalogWords(resource, nested?.field);
  const addText = useAddItemText();
  const catalog =
    nested !== undefined && operation !== undefined && nested.kind !== "delete"
      ? nested.field.catalog === undefined
        ? undefined
        : words(nested.item, nested.present)
      : undefined;
  const chosen: { readonly placed: PlacedAction; readonly target: ActionTarget } | undefined =
    row === undefined
      ? undefined
      : nested !== undefined && operation !== undefined
        ? {
            placed:
              catalog === undefined
                ? placedFor(
                    operation,
                    nested.kind,
                    nested.kind === "create" ? addText(nested.field) : labels[nested.kind],
                    nested.field.itemOperations?.confirmDelete !== false,
                  )
                : placedFor(operation, nested.kind, catalog.label, false, catalog),
            target: itemTarget(
              operation,
              id,
              nested.item,
              nested.field.itemOperations?.key ?? "id",
            ),
          }
        : item !== undefined
          ? undefined
          : RECORD_PLACEMENTS.flatMap((placement) => actionsAt(admin, resource, placement, row))
              .filter((candidate) => candidate.operation.id === operationId)
              .map((placed) => ({
                placed,
                target: { kind: "record" as const, id, record: row },
              }))[0];
  const allowed = actionPermission(permissions, operationId).allowed;
  const ready = chosen !== undefined && allowed;
  const editor = item !== undefined && nested !== undefined && nested.kind !== "delete";
  const settled = row !== undefined && !ready;
  const open = useEffectEvent(() => {
    if (launched.current || chosen === undefined) return;
    launched.current = true;
    launcher.launch(chosen.placed, chosen.target, undefined, undefined, "link");
    if (!editor) onLaunched?.();
  });
  const finish = useEffectEvent(() => onClosed?.());
  useEffect(() => {
    if (ready) open();
  }, [ready]);
  useEffect(() => {
    if (settled) finish();
  }, [settled]);
  const shown = launcher.open;
  const seen = useRef(false);
  useEffect(() => {
    if (shown) seen.current = true;
    else if (seen.current && editor) finish();
  }, [shown, editor]);
  return launcher.dialog;
}
