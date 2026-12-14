import type { ReactElement } from "react";
import { Checkbox } from "@/shared/ui/shadcn";

export function Consent({
  label,
  checked,
  onChange,
}: {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}): ReactElement {
  return (
    <label
      data-slot="action-consent"
      className="flex cursor-pointer items-start gap-2 text-sm text-text-primary"
    >
      <Checkbox
        className="mt-0.5"
        checked={checked}
        onCheckedChange={(next) => onChange(next === true)}
      />
      <span>{label}</span>
    </label>
  );
}

export function consentKey(
  resetOn: readonly string[] | undefined,
  subject: Readonly<Record<string, unknown>> | undefined,
): string {
  return JSON.stringify((resetOn ?? []).map((name) => subject?.[name] ?? null));
}
