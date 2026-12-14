import type { FieldDef } from "@admigo/core";
import type { ReactElement } from "react";
import { useUnionVariants } from "../model/use-union-variants";
import { FieldInput } from "./field-input";
import type { FieldInputProps } from "./field-input";
import { EnumInput } from "./choice-input";

export function UnionInput(props: FieldInputProps): ReactElement {
  const { field, value, onChange } = props;
  const variants = useUnionVariants(field);
  const discriminator = field.union?.discriminator ?? "type";
  const row = typeof value === "object" && value !== null && !Array.isArray(value) ? value : {};
  const current: unknown = Reflect.get(row, discriminator);
  const keyOf = (variant: (typeof variants)[number]) => variant.value ?? variant.label;
  const variant = variants.find((candidate) => keyOf(candidate) === current);
  const choice: FieldDef = {
    ...field,
    union: undefined,
    type: "enum",
    enumValues: variants.map(keyOf),
  };
  return (
    <div data-slot="union-input" className="flex min-w-0 flex-col gap-3">
      <EnumInput
        {...props}
        field={choice}
        value={typeof current === "string" ? current : null}
        enumLabel={(key) =>
          variants.find((candidate) => keyOf(candidate) === key)?.label ?? String(key)
        }
        onChange={(next) => onChange(next === null ? null : { [discriminator]: next })}
      />
      {variant === undefined || variant.fields.length === 0 ? null : (
        <div data-slot="union-fields" className="flex flex-col gap-3 border-s border-border ps-3">
          {variant.fields.map((part) => {
            const partId = `${props.id}-${part.name}`;
            return (
              <div key={part.name} className="flex min-w-0 flex-col gap-1.5">
                <label htmlFor={partId} className="text-xs font-medium text-text-strong">
                  {part.label}
                </label>
                <FieldInput
                  id={partId}
                  field={part}
                  label={part.label}
                  value={Reflect.get(row, part.name)}
                  invalid={props.issues?.[part.name] !== undefined}
                  describedBy={undefined}
                  compact={props.compact}
                  enumLabel={String}
                  resource={props.resource}
                  onChange={(next) =>
                    onChange({ ...row, [discriminator]: current, [part.name]: next })
                  }
                  onBlur={props.onBlur}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
