import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ProviderMark } from "@/shared/ui/brand";
import { Button, Spinner } from "@/shared/ui/shadcn";
import type { Attempt } from "../model/attempt";
import type { PasswordOption, RedirectOption } from "../model/options";
import { useRedirectInput } from "../model/redirect";
import { useSignInSlots } from "./slots";
import { useIdentifierCopy } from "./password-form";

export interface OptionButtonProps {
  readonly icon: ReactNode;
  readonly label: string;
  readonly pending?: boolean;
  readonly disabled?: boolean;
  readonly autoFocus?: boolean;
  readonly onClick: () => void;
}

export function OptionButton({
  icon,
  label,
  pending = false,
  disabled = false,
  autoFocus,
  onClick,
}: OptionButtonProps): ReactElement {
  return (
    <Button
      type="button"
      variant="outline"
      className="w-full"
      disabled={disabled || pending}
      focusableWhenDisabled
      aria-busy={pending}
      autoFocus={autoFocus}
      onClick={onClick}
    >
      {pending ? <Spinner aria-hidden /> : icon}
      {label}
    </Button>
  );
}

export function useProviderLabel(): (option: RedirectOption) => string {
  const { t } = useTranslation();
  return (option) =>
    option.provider === undefined
      ? t(($) => $.auth.signIn.providerFallback)
      : t(($) => $.auth.signIn.provider, { provider: option.provider });
}

export function ProviderButton({
  option,
  attempt,
  returnTo,
  popup = false,
  autoFocus,
}: {
  readonly option: RedirectOption;
  readonly attempt: Attempt;
  readonly returnTo: string;
  readonly popup?: boolean;
  readonly autoFocus?: boolean;
}): ReactNode {
  const label = useProviderLabel();
  const toInput = useRedirectInput(returnTo, popup);
  const { renderProvider } = useSignInSlots();
  const button = {
    ...(option.provider === undefined ? {} : { provider: option.provider }),
    label: label(option),
    mark: <ProviderMark provider={option.provider} />,
    pending: attempt.pending === option,
    disabled: attempt.pending !== undefined,
    onClick: () => void attempt.run(option, toInput(option)),
  };
  if (renderProvider !== undefined) return renderProvider(button);
  return (
    <OptionButton
      icon={button.mark}
      label={button.label}
      pending={button.pending}
      disabled={button.disabled}
      autoFocus={autoFocus}
      onClick={button.onClick}
    />
  );
}

export function PasswordOptionButton({
  option,
  disabled,
  autoFocus,
  onClick,
}: {
  readonly option: PasswordOption;
  readonly disabled: boolean;
  readonly autoFocus?: boolean;
  readonly onClick: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const copy = useIdentifierCopy(option);
  return (
    <OptionButton
      icon={<HugeiconsIcon icon={copy.icon} strokeWidth={1.5} aria-hidden />}
      label={
        copy.email ? t(($) => $.auth.signIn.option.email) : t(($) => $.auth.signIn.option.username)
      }
      disabled={disabled}
      autoFocus={autoFocus}
      onClick={onClick}
    />
  );
}
