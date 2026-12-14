import { Key01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "@/entities/session";
import { useAttempt } from "../model/attempt";
import { apiKeyOf, optionsOf, passwordOf, redirectsOf } from "../model/options";
import { useReturnTo } from "../model/redirect";
import { ApiKeyForm } from "./api-key-form";
import { OptionButton, PasswordOptionButton, ProviderButton } from "./option-button";
import { FailureAlert, OrSeparator } from "./parts";
import { PasswordForm } from "./password-form";

export interface SignInMethodsProps {
  readonly className?: string;
}

interface MethodsProps extends SignInMethodsProps {
  readonly returnTo?: string;
  readonly dialog?: { readonly identifier?: string; readonly actions: ReactNode };
}

export function SignInMethods({ returnTo: given, dialog, className }: MethodsProps): ReactNode {
  const { t } = useTranslation();
  const fallback = useReturnTo();
  const returnTo = given ?? fallback;
  const { method } = useSession();
  const attempt = useAttempt();
  const options = optionsOf(method);
  const password = passwordOf(options);
  const redirects = redirectsOf(options);
  const apiKey = apiKeyOf(options) !== undefined;
  const [useKey, setUseKey] = useState(password === undefined && apiKey);
  if (options.length === 0) return null;
  const busy = attempt.pending !== undefined;
  const switchTo = (key: boolean) => {
    attempt.reset();
    setUseKey(key);
  };

  const credential = useKey ? (
    <ApiKeyForm attempt={attempt} actions={dialog?.actions} autoFocus={dialog !== undefined} />
  ) : password === undefined ? null : (
    <PasswordForm
      option={password}
      attempt={attempt}
      identifier={dialog?.identifier}
      fixed={dialog?.identifier !== undefined}
      actions={dialog?.actions}
      autoFocus={dialog !== undefined}
    />
  );
  const alternatives = [
    ...redirects.map((option) => (
      <ProviderButton
        key={`redirect:${option.provider ?? ""}`}
        option={option}
        attempt={attempt}
        returnTo={returnTo}
        popup={dialog !== undefined}
      />
    )),
    ...(apiKey && password !== undefined && !useKey
      ? [
          <OptionButton
            key="apiKey"
            icon={<HugeiconsIcon icon={Key01Icon} strokeWidth={1.5} aria-hidden />}
            label={t(($) => $.auth.signIn.option.apiKey)}
            disabled={busy}
            onClick={() => switchTo(true)}
          />,
        ]
      : []),
    ...(password !== undefined && useKey
      ? [
          <PasswordOptionButton
            key="password"
            option={password}
            disabled={busy}
            onClick={() => switchTo(false)}
          />,
        ]
      : []),
  ];

  return (
    <div data-slot="sign-in-methods" className={cn("flex flex-col gap-4", className)}>
      <FailureAlert failure={attempt.failure} />
      {credential}
      {credential !== null && alternatives.length > 0 ? <OrSeparator /> : null}
      {alternatives.length > 0 ? <div className="flex flex-col gap-2">{alternatives}</div> : null}
      {credential === null && dialog !== undefined ? (
        <div className="flex justify-end">{dialog.actions}</div>
      ) : null}
    </div>
  );
}
