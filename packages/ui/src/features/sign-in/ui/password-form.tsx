import { LockPasswordIcon, Mail01Icon, UserIcon } from "@hugeicons/core-free-icons";
import { useId, useRef, useState } from "react";
import type { FormEvent, ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Attempt } from "../model/attempt";
import type { PasswordOption } from "../model/options";
import { CredentialField } from "./fields";
import { FormFooter, RememberField } from "./parts";
import { useSignInSlots } from "./slots";

export interface PasswordFormProps {
  readonly option: PasswordOption;
  readonly attempt: Attempt;
  readonly identifier?: string;
  readonly fixed?: boolean;
  readonly actions?: ReactNode;
  readonly autoFocus?: boolean;
  readonly identity?: ReactNode;
}

function ForgotLink({ href }: { readonly href: string | undefined }): ReactNode {
  const { t } = useTranslation();
  if (href === undefined) return null;
  return (
    <a
      href={href}
      className="rounded-sm text-xs text-text-secondary underline-offset-4 transition-colors duration-fast outline-none hover:text-text-strong hover:underline focus-visible:focus-ring"
    >
      {t(($) => $.auth.signIn.forgot)}
    </a>
  );
}

const OWN_FIELDS = new Set(["username", "password"]);

function extraOf(data: FormData): Readonly<Record<string, string>> | undefined {
  const entries = [...data.entries()].filter(
    (entry): entry is [string, string] => !OWN_FIELDS.has(entry[0]) && typeof entry[1] === "string",
  );
  return entries.length === 0 ? undefined : Object.fromEntries(entries);
}

export function useIdentifierCopy(option: PasswordOption) {
  const { t } = useTranslation();
  const email = option.identifier === "email";
  return {
    email,
    icon: email ? Mail01Icon : UserIcon,
    label: email ? t(($) => $.auth.signIn.email) : t(($) => $.auth.signIn.username),
    required: email
      ? t(($) => $.auth.signIn.required.email)
      : t(($) => $.auth.signIn.required.username),
  };
}

export function PasswordForm({
  option,
  attempt,
  identifier,
  fixed = false,
  actions,
  autoFocus = false,
  identity,
}: PasswordFormProps): ReactElement {
  const { t } = useTranslation();
  const id = useId();
  const copy = useIdentifierCopy(option);
  const { fields } = useSignInSlots();
  const [remember, setRemember] = useState(false);
  const [missing, setMissing] = useState({ identifier: false, password: false });
  const identifierRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const failed = attempt.failure === "invalid" || attempt.failure === "invalidUsername";
  const pending = attempt.pending !== undefined;
  const showIdentifier = identity === undefined;

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const typed = String(data.get("username") ?? "").trim();
    const password = String(data.get("password") ?? "");
    const extra = extraOf(data);
    const next = { identifier: typed === "", password: password === "" };
    setMissing(next);
    if (next.identifier || next.password) {
      (next.identifier ? identifierRef : passwordRef).current?.focus();
      return;
    }
    await attempt.run(
      option,
      {
        kind: "password",
        identifier: typed,
        password,
        ...(option.remember ? { remember } : {}),
        ...(extra === undefined ? {} : { extra }),
      },
      () => {
        if (passwordRef.current !== null) passwordRef.current.value = "";
        passwordRef.current?.focus();
      },
    );
  }

  return (
    <form
      method="post"
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => void submit(event)}
    >
      {showIdentifier ? (
        <CredentialField
          id={`${id}-identifier`}
          label={copy.label}
          icon={copy.icon}
          inputRef={identifierRef}
          name="username"
          type={copy.email ? "email" : "text"}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          defaultValue={identifier}
          maxLength={option.maxLength?.identifier}
          readOnly={fixed}
          autoFocus={autoFocus && identifier === undefined}
          invalid={missing.identifier || failed}
          error={missing.identifier ? copy.required : undefined}
        />
      ) : (
        <>
          {identity}
          <input
            ref={identifierRef}
            name="username"
            type={copy.email ? "email" : "text"}
            autoComplete="username"
            value={identifier ?? ""}
            readOnly
            hidden
          />
        </>
      )}
      <CredentialField
        id={`${id}-password`}
        label={t(($) => $.auth.signIn.password)}
        icon={LockPasswordIcon}
        secret
        inputRef={passwordRef}
        name="password"
        autoComplete="current-password"
        maxLength={option.maxLength?.password}
        autoFocus={autoFocus && identifier !== undefined}
        invalid={missing.password || failed}
        error={missing.password ? t(($) => $.auth.signIn.required.password) : undefined}
        aside={actions === undefined ? <ForgotLink href={option.forgot} /> : undefined}
      />
      {actions === undefined ? fields : null}
      {option.remember && actions === undefined ? (
        <RememberField checked={remember} onChange={setRemember} />
      ) : null}
      <FormFooter
        pending={attempt.pending?.kind === "password"}
        disabled={pending}
        label={
          attempt.pending?.kind === "password"
            ? t(($) => $.auth.signIn.submitting)
            : t(($) => $.auth.signIn.submit)
        }
        actions={actions}
      />
    </form>
  );
}
