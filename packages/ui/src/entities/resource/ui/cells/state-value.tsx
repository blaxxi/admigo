import { labelFromName } from "@admigo/core/primitives";
import type { ResourceDef } from "@admigo/core";
import type { ReactElement } from "react";
import type { EventChange } from "../../model/event";
import { Cell } from "./cell";

export function StateValue({
  resource,
  change,
  state,
}: {
  readonly resource: ResourceDef | undefined;
  readonly change: EventChange;
  readonly state: string;
}): ReactElement {
  const field = resource?.fields.find((candidate) =>
    [change.from, change.to].every((value) =>
      (candidate.enumValues ?? []).some((option) => String(option) === value),
    ),
  );
  if (resource === undefined || field === undefined) return <span>{labelFromName(state)}</span>;
  return <Cell def={resource} field={field} record={{ [field.name]: state }} />;
}
