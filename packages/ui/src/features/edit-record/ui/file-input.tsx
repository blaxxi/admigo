import { cn } from "cn";
import type { ReactElement } from "react";
import { BARE, Shell } from "./field-shell";
import type { FieldInputProps } from "./field-input";

const IMAGE_FILES = "image/*";

export function FileInput(props: FieldInputProps): ReactElement {
  const { field, invalid, describedBy, onBlur, onChange, id, compact, status } = props;
  return (
    <Shell compact={compact} status={status}>
      <input
        id={id}
        type="file"
        aria-invalid={invalid}
        aria-describedby={describedBy}
        onBlur={onBlur}
        {...(field.file?.accept !== undefined
          ? { accept: field.file.accept.join(",") }
          : field.type === "image"
            ? { accept: IMAGE_FILES }
            : {})}
        onChange={(event) => onChange(event.target.files?.[0] ?? null)}
        className={cn(BARE, "py-1.5 file:me-3 file:border-0 file:bg-transparent file:font-medium")}
      />
    </Shell>
  );
}
