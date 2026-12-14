import type { ReactElement } from "react";
import { colorField, ColorValue, titleField } from "@/entities/resource";
import { defineKind } from "@/shared/config";
import type { KindInputProps, KindValueProps } from "@/shared/config";
import { ColorInput } from "./color-input";

const FREE = { kind: "free" } as const;

function ColorCell({ value, field, resource, record }: KindValueProps<string>): ReactElement {
  const title = titleField(resource);
  const named =
    title !== undefined &&
    title.name !== field.name &&
    typeof record[title.name] === "string" &&
    record[title.name] !== "";
  return <ColorValue def={resource} field={field} value={value} named={named} />;
}

function ColorKindInput({ options, onChange, ...props }: KindInputProps<string>): ReactElement {
  return (
    <ColorInput
      {...props}
      onChange={(next) => onChange(typeof next === "string" ? next : null)}
      color={colorField(props.field) ?? FREE}
      enumLabel={(value) =>
        options.find((option) => option.value === String(value))?.label ?? String(value)
      }
    />
  );
}

export const colorKind = defineKind<string>({
  name: "color",
  match: (field) => colorField(field) !== undefined,
  parse: (value) => (typeof value === "string" ? value : undefined),
  text: (value, field) => field.enumLabels?.[value] ?? value,
  cell: ColorCell,
  input: ColorKindInput,
});
