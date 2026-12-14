import { ArrowLeft01Icon, Key01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { AnimatePresence, m } from "motion/react";
import { useId, useRef, useState } from "react";
import type { FormEvent, ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "@/entities/session";
import { Button } from "@/shared/ui/shadcn";
import { useAttempt } from "../model/attempt";
import type { Attempt } from "../model/attempt";
import { optionsOf } from "../model/options";
import type { PasswordOption } from "../model/options";
import type { SignInOption } from "@/shared/auth";
import { ApiKeyForm } from "./api-key-form";
import { CredentialField } from "./fields";
import { OptionButton, PasswordOptionButton, ProviderButton } from "./option-button";
import { FailureAlert, PanelHeading, SubmitButton } from "./parts";
import type { SignInHeadingProps } from "./parts";
import { PasswordForm, useIdentifierCopy } from "./password-form";

type Step =
  | { readonly kind: "choose" }
  | { readonly kind: "identifier"; readonly option: PasswordOption; readonly initial?: string }
  | { readonly kind: "secret"; readonly option: PasswordOption; readonly identifier: string }
  | { readonly kind: "apiKey" };

const STEP_MOTION = {
  initial: { opacity: 0, x: 8 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -8 },
  transition: { duration: 0.16, ease: [0.2, 0, 0, 1] },
} as const;

function firstStep(options: readonly SignInOption[]): Step {
  const [only] = options;
  if (options.length !== 1 || only === undefined) return { kind: "choose" };
  if (only.kind === "password") return { kind: "identifier", option: only };
  if (only.kind === "apiKey") return { kind: "apiKey" };
  return { kind: "choose" };
}

function useLead(step: Step, options: readonly SignInOption[]): string {
  const { t } = useTranslation();
  switch (step.kind) {
    case "choose": {
      const [only] = options;
      if (options.length === 1 && only?.kind === "redirect") {
        return only.provider === undefined
          ? t(($) => $.auth.signIn.lead.sso)
          : t(($) => $.auth.signIn.lead.provider, { provider: only.provider });
      }
      return t(($) => $.auth.signIn.lead.choice);
    }
    case "identifier":
      return step.option.identifier === "email"
        ? t(($) => $.auth.signIn.lead.identifierEmail)
        : t(($) => $.auth.signIn.lead.identifierUsername);
    case "secret":
      return t(($) => $.auth.signIn.lead.secret);
    case "apiKey":
      return t(($) => $.auth.signIn.lead.apiKey);
  }
}

function Choices({
  options,
  attempt,
  returnTo,
  onPick,
}: {
  readonly options: readonly SignInOption[];
  readonly attempt: Attempt;
  readonly returnTo: string;
  readonly onPick: (step: Step) => void;
}): ReactElement {
  const { t } = useTranslation();
  const busy = attempt.pending !== undefined;
  return (
    <div className="flex flex-col gap-2">
      {options.map((option, index) => {
        switch (option.kind) {
          case "redirect":
            return (
              <ProviderButton
                key={`redirect:${option.provider ?? ""}`}
                option={option}
                attempt={attempt}
                returnTo={returnTo}
                autoFocus={index === 0}
              />
            );
          case "password":
            return (
              <PasswordOptionButton
                key="password"
                option={option}
                disabled={busy}
                autoFocus={index === 0}
                onClick={() => onPick({ kind: "identifier", option })}
              />
            );
          case "apiKey":
            return (
              <OptionButton
                key="apiKey"
                icon={<HugeiconsIcon icon={Key01Icon} strokeWidth={1.5} aria-hidden />}
                label={t(($) => $.auth.signIn.option.apiKey)}
                disabled={busy}
                autoFocus={index === 0}
                onClick={() => onPick({ kind: "apiKey" })}
              />
            );
        }
      })}
    </div>
  );
}

function IdentifierStep({
  option,
  initial,
  onNext,
}: {
  readonly option: PasswordOption;
  readonly initial: string | undefined;
  readonly onNext: (identifier: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const id = useId();
  const copy = useIdentifierCopy(option);
  const [missing, setMissing] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const identifier = String(new FormData(event.currentTarget).get("username") ?? "").trim();
    setMissing(identifier === "");
    if (identifier === "") {
      ref.current?.focus();
      return;
    }
    onNext(identifier);
  }

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={submit}>
      <CredentialField
        id={`${id}-identifier`}
        label={copy.label}
        icon={copy.icon}
        inputRef={ref}
        name="username"
        type={copy.email ? "email" : "text"}
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        defaultValue={initial}
        maxLength={option.maxLength?.identifier}
        autoFocus
        invalid={missing}
        error={missing ? copy.required : undefined}
      />
      <SubmitButton pending={false}>{t(($) => $.auth.signIn.next)}</SubmitButton>
    </form>
  );
}

function Identity({
  option,
  identifier,
  onChange,
}: {
  readonly option: PasswordOption;
  readonly identifier: string;
  readonly onChange: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const copy = useIdentifierCopy(option);
  return (
    <div
      data-slot="sign-in-identity"
      className="flex h-(--field-h) min-w-0 items-center gap-2 rounded-md border border-border bg-fill-subtle ps-2.5 pe-1"
    >
      <HugeiconsIcon
        icon={copy.icon}
        strokeWidth={1.5}
        aria-hidden
        className="size-4 shrink-0 text-icon"
      />
      <span className="min-w-0 flex-1 truncate text-sm text-text-strong">{identifier}</span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="text-xs"
        aria-label={
          copy.email ? t(($) => $.auth.signIn.changeEmail) : t(($) => $.auth.signIn.changeUsername)
        }
        onClick={onChange}
      >
        {t(($) => $.auth.signIn.change)}
      </Button>
    </div>
  );
}

function BackButton({ onClick }: { readonly onClick: () => void }): ReactElement {
  const { t } = useTranslation();
  return (
    <Button type="button" variant="ghost" size="sm" className="self-center" onClick={onClick}>
      <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={1.5} data-icon="inline-start" />
      {t(($) => $.auth.signIn.back)}
    </Button>
  );
}

function StepBody({
  step,
  options,
  attempt,
  returnTo,
  onStep,
}: {
  readonly step: Step;
  readonly options: readonly SignInOption[];
  readonly attempt: Attempt;
  readonly returnTo: string;
  readonly onStep: (step: Step) => void;
}): ReactNode {
  switch (step.kind) {
    case "choose":
      return <Choices options={options} attempt={attempt} returnTo={returnTo} onPick={onStep} />;
    case "identifier":
      return (
        <IdentifierStep
          option={step.option}
          initial={step.initial}
          onNext={(identifier) => onStep({ kind: "secret", option: step.option, identifier })}
        />
      );
    case "secret":
      return (
        <PasswordForm
          option={step.option}
          attempt={attempt}
          identifier={step.identifier}
          autoFocus
          identity={
            <Identity
              option={step.option}
              identifier={step.identifier}
              onChange={() =>
                onStep({ kind: "identifier", option: step.option, initial: step.identifier })
              }
            />
          }
        />
      );
    case "apiKey":
      return <ApiKeyForm attempt={attempt} autoFocus />;
  }
}

export function SignInPicker({
  returnTo,
  headingId,
  heading,
}: {
  readonly returnTo: string;
  readonly headingId: string;
  readonly heading: SignInHeadingProps;
}): ReactElement {
  const { method } = useSession();
  const options = optionsOf(method);
  const attempt = useAttempt();
  const [step, setStep] = useState<Step>(() => firstStep(options));
  const lead = useLead(step, options);
  const start = firstStep(options);
  const canGoBack = step.kind !== start.kind && options.length > 1;

  function go(next: Step): void {
    attempt.reset();
    setStep(next);
  }

  return (
    <div className="flex flex-col gap-6">
      <PanelHeading
        {...heading}
        id={headingId}
        lead={lead}
        description={step.kind === start.kind ? heading.description : undefined}
      />
      <div className="flex flex-col gap-4">
        <FailureAlert failure={attempt.failure} />
        <AnimatePresence mode="wait" initial={false}>
          <m.div key={step.kind} className="flex flex-col gap-4" {...STEP_MOTION}>
            <StepBody
              step={step}
              options={options}
              attempt={attempt}
              returnTo={returnTo}
              onStep={go}
            />
            {canGoBack ? <BackButton onClick={() => go({ kind: "choose" })} /> : null}
          </m.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
