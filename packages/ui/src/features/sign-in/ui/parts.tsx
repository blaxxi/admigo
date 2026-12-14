import { Alert02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { useId } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSettings } from "@/shared/config";
import { Alert, AlertDescription } from "@/shared/ui/reui";
import { Button, Checkbox, Label, Spinner } from "@/shared/ui/shadcn";
import type { SignInFailure } from "../model/failure";

export function FailureAlert({ failure }: { readonly failure?: SignInFailure }): ReactNode {
  const { t } = useTranslation();
  if (failure === undefined) return null;
  return (
    <Alert variant="destructive" data-slot="sign-in-failure">
      <HugeiconsIcon icon={Alert02Icon} strokeWidth={1.5} />
      <AlertDescription>{t(($) => $.auth.failure[failure])}</AlertDescription>
    </Alert>
  );
}

export function RememberField({
  checked,
  onChange,
}: {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className="flex items-center gap-2" data-slot="sign-in-remember">
      <Checkbox id={id} checked={checked} onCheckedChange={(next) => onChange(next)} />
      <Label htmlFor={id} className="font-normal">
        {t(($) => $.auth.signIn.remember)}
      </Label>
    </div>
  );
}

export function SubmitButton({
  pending,
  disabled = false,
  children,
  wide = true,
}: {
  readonly pending: boolean;
  readonly disabled?: boolean;
  readonly children: ReactNode;
  readonly wide?: boolean;
}): ReactElement {
  return (
    <Button
      type="submit"
      disabled={pending || disabled}
      focusableWhenDisabled
      aria-busy={pending}
      className={cn(wide && "w-full")}
    >
      {pending ? <Spinner aria-hidden /> : null}
      {children}
    </Button>
  );
}

export function FormFooter({
  pending,
  disabled,
  label,
  actions,
}: {
  readonly pending: boolean;
  readonly disabled?: boolean;
  readonly label: string;
  readonly actions?: ReactNode;
}): ReactElement {
  if (actions === undefined) {
    return (
      <SubmitButton pending={pending} disabled={disabled}>
        {label}
      </SubmitButton>
    );
  }
  return (
    <div className="flex items-center justify-end gap-2">
      {actions}
      <SubmitButton pending={pending} disabled={disabled} wide={false}>
        {label}
      </SubmitButton>
    </div>
  );
}

export function OrSeparator(): ReactElement {
  const { t } = useTranslation();
  return (
    <div data-slot="sign-in-separator" className="flex items-center gap-3">
      <span aria-hidden className="h-px flex-1 bg-border" />
      <span className="text-xs text-text-tertiary">{t(($) => $.auth.signIn.or)}</span>
      <span aria-hidden className="h-px flex-1 bg-border" />
    </div>
  );
}

export interface SignInHeadingProps {
  readonly id?: string;
  readonly title?: string;
  readonly description?: string;
  readonly align?: "center" | "start";
  readonly className?: string;
}

export function PanelHeading({
  id,
  lead,
  title,
  description,
  align = "start",
  className,
}: SignInHeadingProps & { readonly lead: string }): ReactElement {
  const { t } = useTranslation();
  const { brand } = useSettings();
  return (
    <header
      data-slot="sign-in-heading"
      className={cn("flex flex-col gap-1", align === "center" && "text-center", className)}
    >
      <h1 id={id} className="text-xl font-semibold text-balance text-text-strong">
        {title ?? t(($) => $.auth.signIn.title, { app: brand.name })}
      </h1>
      <p className="text-sm text-pretty text-text-secondary">{description ?? lead}</p>
    </header>
  );
}
