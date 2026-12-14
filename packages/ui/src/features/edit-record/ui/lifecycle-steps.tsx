import type { AdminResource } from "@admigo/core";
import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useUpdateRecord } from "../model/mutations";
import { lifecycleField, nextSteps, usePermissions } from "@/entities/resource";
import type { LifecycleStep } from "@/entities/resource";
import { inlineLabel, useFormat, useLabel } from "@/shared/i18n";
import { fillAction } from "@/shared/api";
import { useScopeLabel } from "../model/scope-label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  ButtonGroup,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/shadcn";

type Row = Readonly<Record<string, unknown>>;

export function LifecycleSteps({
  resource,
  id,
  record,
  variant = "outline",
}: {
  readonly resource: AdminResource;
  readonly id: string;
  readonly record: Row;
  readonly variant?: "outline" | "ghost";
}): ReactElement | null {
  const { t } = useTranslation();
  const label = useLabel();
  const format = useFormat();
  const update = useUpdateRecord(resource);
  const [asking, setAsking] = useState<LifecycleStep | undefined>(undefined);
  const { def } = resource;
  const labelOf = useScopeLabel(def);
  const allowed = usePermissions(resource).update.allowed;
  const field = lifecycleField(def);
  if (field === undefined || !def.operations.update || !allowed) return null;
  const steps = nextSteps(
    field,
    record[field.name],
    ({ to, back }) => {
      const state = inlineLabel(label.enumValue(def, field, to), format.locale);
      return back ? t(($) => $.actions.stepBack, { state }) : t(($) => $.actions.stepTo, { state });
    },
    record,
  );
  const [first, ...rest] = steps;
  if (first === undefined) return null;
  const confirm = field.lifecycle?.confirm;
  const send = (to: string) => update.mutate({ id, data: { [field.name]: to } });
  const move = (to: string) => {
    const step = steps.find((candidate) => candidate.to === to);
    if (confirm === undefined || step === undefined) send(to);
    else setAsking(step);
  };
  return (
    <ButtonGroup data-slot="lifecycle-steps">
      {asking === undefined ? null : (
        <AlertDialog open onOpenChange={(open) => (open ? undefined : setAsking(undefined))}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{asking.label}</AlertDialogTitle>
              <AlertDialogDescription>
                {fillAction(confirm ?? "", { record: { ...record, $to: asking.to } }, labelOf)}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t(($) => $.form.cancel)}</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  send(asking.to);
                  setAsking(undefined);
                }}
              >
                {asking.label}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
      <Button
        variant={variant}
        size="sm"
        disabled={update.isPending}
        onClick={(event) => {
          event.stopPropagation();
          move(first.to);
        }}
      >
        {first.label}
      </Button>
      {rest.length === 0 ? null : (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant={variant}
                size="icon-sm"
                disabled={update.isPending}
                aria-label={t(($) => $.actions.moreSteps)}
              />
            }
          >
            <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={1.5} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {rest.map((step) => (
              <DropdownMenuItem key={step.to} onClick={() => move(step.to)}>
                {step.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </ButtonGroup>
  );
}
