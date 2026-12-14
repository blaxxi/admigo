import type { OperationDef } from "@admigo/core";

type DialogWidth = NonNullable<OperationDef["formWidth"]>;

const WIDTHS: Readonly<Record<DialogWidth, string>> = {
  sm: "sm:max-w-md",
  md: "sm:max-w-xl",
  lg: "sm:max-w-2xl",
};

function fitting(sections: OperationDef["sections"] = []): DialogWidth {
  if (sections.some((section) => section.fields.some((entry) => typeof entry !== "string")))
    return "lg";
  return sections.length > 0 ? "md" : "sm";
}

export function dialogWidth(operation: OperationDef | undefined): string {
  return WIDTHS[operation?.formWidth ?? fitting(operation?.sections)];
}
