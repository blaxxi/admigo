import { useState } from "react";
import { shows } from "@/entities/resource";
import type { FormSection } from "./form-sections";

type Values = Readonly<Record<string, unknown>>;

export interface FormSteps {
  readonly shown: readonly FormSection[];
  readonly current: string | undefined;
  readonly select: (id: string) => void;
  readonly open: (names: readonly string[]) => void;
}

export function useFormSteps(
  sections: readonly FormSection[],
  context: Values,
  stepped: boolean,
): FormSteps {
  const [step, setStep] = useState<string | undefined>(undefined);
  const shown = sections.filter((section) => section.fields.some((field) => shows(field, context)));
  const open = (names: readonly string[]) => {
    if (!stepped) return;
    const roots = names.map((name) => name.split(".")[0] ?? name);
    const target = shown.find((section) =>
      section.fields.some((field) => roots.includes(field.name)),
    );
    if (target !== undefined) setStep(target.id);
  };
  const current = shown.some((section) => section.id === step) ? step : shown[0]?.id;
  return { shown, current, select: setStep, open };
}
