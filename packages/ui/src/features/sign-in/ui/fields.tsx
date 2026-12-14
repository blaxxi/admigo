import { ViewIcon, ViewOffSlashIcon } from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { useState } from "react";
import type { ComponentProps, ReactElement, ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";
import { FIELD_SURFACE, FIELD_TEXT } from "@/shared/ui/data";
import { Button, Field, FieldDescription, FieldError, FieldLabel } from "@/shared/ui/shadcn";

const SHELL = cn(
  FIELD_SURFACE,
  "flex h-(--field-h) w-full min-w-0 items-center gap-2 ps-2.5 focus-within:focus-ring-field has-aria-invalid:border-destructive",
);

export interface CredentialFieldProps extends Omit<
  ComponentProps<"input">,
  "id" | "ref" | "children"
> {
  readonly id: string;
  readonly label: string;
  readonly icon: IconSvgElement;
  readonly invalid: boolean;
  readonly inputRef?: RefObject<HTMLInputElement | null>;
  readonly secret?: boolean;
  readonly aside?: ReactNode;
  readonly hint?: string;
  readonly error?: string;
}

function Reveal({
  visible,
  onToggle,
}: {
  readonly visible: boolean;
  readonly onToggle: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      aria-label={
        visible ? t(($) => $.auth.signIn.hidePassword) : t(($) => $.auth.signIn.showPassword)
      }
      aria-pressed={visible}
      onClick={onToggle}
    >
      <HugeiconsIcon icon={visible ? ViewOffSlashIcon : ViewIcon} strokeWidth={1.5} />
    </Button>
  );
}

export function CredentialField({
  id,
  label,
  icon,
  invalid,
  inputRef,
  secret = false,
  aside,
  hint,
  error,
  ...input
}: CredentialFieldProps): ReactElement {
  const [visible, setVisible] = useState(false);
  const described = [
    hint === undefined ? "" : `${id}-hint`,
    error === undefined ? "" : `${id}-error`,
  ]
    .filter((part) => part !== "")
    .join(" ");
  return (
    <Field data-invalid={error === undefined ? undefined : true}>
      <div className="flex min-h-5 items-center justify-between gap-2">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {aside}
      </div>
      <div data-slot="field-shell" className={cn(SHELL, secret ? "pe-1.5" : "pe-2.5")}>
        <HugeiconsIcon
          icon={icon}
          strokeWidth={1.5}
          aria-hidden
          className="size-4 shrink-0 text-icon"
        />
        <input
          {...input}
          ref={inputRef}
          id={id}
          type={secret ? (visible ? "text" : "password") : input.type}
          aria-invalid={invalid}
          aria-describedby={described === "" ? undefined : described}
          className={cn(FIELD_TEXT, "read-only:text-text-secondary")}
        />
        {secret ? (
          <Reveal visible={visible} onToggle={() => setVisible((shown) => !shown)} />
        ) : null}
      </div>
      {hint === undefined ? null : <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>}
      {error === undefined ? null : <FieldError id={`${id}-error`}>{error}</FieldError>}
    </Field>
  );
}
