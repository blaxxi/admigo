import type { AdminResource, BulkResult, BulkSelection, Id } from "@admigo/core";
import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { RecordPicker } from "@/entities/resource";
import { useLabel } from "@/shared/i18n";
import { useNotify } from "@/shared/lib";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Spinner,
} from "@/shared/ui/shadcn";
import type { MoveTarget } from "../model/move";
import { useInvalidate } from "../model/use-run-action";

export interface MoveRequest {
  readonly move: MoveTarget;
  readonly selection: BulkSelection;
  readonly count: number;
  readonly onDone: (result: BulkResult) => void;
}

export function MoveDialog({
  resource,
  request,
  onClose,
}: {
  readonly resource: AdminResource;
  readonly request: MoveRequest;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const notify = useNotify();
  const pickerId = useId();
  const invalidate = useInvalidate(resource);
  const [value, setValue] = useState<Id | null>(null);
  const { field, target } = request.move;
  const name = label.field(resource.def, field);
  const move = useMutation({
    mutationFn: (to: Id) => resource.updateMany(request.selection, { [field.name]: to }),
    onSettled: () => invalidate(),
  });
  const confirm = () => {
    if (value === null) return;
    move.mutate(value, {
      onSuccess: (result) => {
        notify.success(($) => $.actions.bulkSummary, {
          succeeded: result.succeeded.length,
          failed: result.failed.length,
          unconfirmed: result.unconfirmed.length,
        });
        request.onDone(result);
        onClose();
      },
      onError: () =>
        notify.error(($) => $.actions.failed, {
          label: t(($) => $.actions.move, { target: name.toLocaleLowerCase() }),
        }),
    });
  };
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {t(($) => $.actions.moveTitle, {
              count: request.count,
              one: (
                label.resourceOne(resource.def) ?? label.resource(resource.def)
              ).toLocaleLowerCase(),
              other: label.resourceInline(resource.def),
              target: name.toLocaleLowerCase(),
            })}
          </DialogTitle>
          <DialogDescription>
            {t(($) => $.actions.moveBody, { resource: label.resourceInline(resource.def) })}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={pickerId} className="text-xs font-medium text-text-strong">
            {name}
          </label>
          <RecordPicker
            id={pickerId}
            target={target}
            value={value}
            invalid={false}
            describedBy={undefined}
            compact
            onChange={setValue}
            onBlur={() => undefined}
          />
        </div>
        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={onClose}>
            {t(($) => $.form.cancel)}
          </Button>
          <Button size="sm" disabled={value === null || move.isPending} onClick={confirm}>
            {move.isPending ? <Spinner /> : null}
            {t(($) => $.actions.moveConfirm)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
