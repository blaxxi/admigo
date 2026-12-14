import { Key01Icon } from "@hugeicons/core-free-icons";
import { useId, useRef, useState } from "react";
import type { FormEvent, ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "@/entities/session";
import type { Attempt } from "../model/attempt";
import { CredentialField } from "./fields";
import { apiKeyOf, optionsOf } from "../model/options";
import type { ApiKeyOption } from "../model/options";
import { FormFooter, RememberField } from "./parts";

const API_KEY: ApiKeyOption = { kind: "apiKey" };

export function ApiKeyForm({
  attempt,
  actions,
  autoFocus = false,
}: {
  readonly attempt: Attempt;
  readonly actions?: ReactNode;
  readonly autoFocus?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const id = useId();
  const option = apiKeyOf(optionsOf(useSession().method)) ?? API_KEY;
  const offered = option.remember === true && actions === undefined;
  const [remember, setRemember] = useState(false);
  const [missing, setMissing] = useState(false);
  const keyRef = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const key = String(new FormData(event.currentTarget).get("apiKey") ?? "").trim();
    setMissing(key === "");
    if (key === "") {
      keyRef.current?.focus();
      return;
    }
    await attempt.run(option, { kind: "apiKey", key, ...(offered ? { remember } : {}) }, () =>
      keyRef.current?.select(),
    );
  }

  return (
    <form
      method="post"
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => void submit(event)}
    >
      <CredentialField
        id={`${id}-key`}
        label={t(($) => $.auth.signIn.apiKey)}
        icon={Key01Icon}
        secret
        inputRef={keyRef}
        name="apiKey"
        autoComplete="off"
        spellCheck={false}
        autoFocus={autoFocus}
        invalid={missing || attempt.failure === "invalidKey"}
        hint={t(($) => $.auth.signIn.apiKeyHint)}
        error={missing ? t(($) => $.auth.signIn.required.apiKey) : undefined}
      />
      {offered ? <RememberField checked={remember} onChange={setRemember} /> : null}
      <FormFooter
        pending={attempt.pending?.kind === "apiKey"}
        disabled={attempt.pending !== undefined}
        label={t(($) => $.auth.signIn.apiKeySubmit)}
        actions={actions}
      />
    </form>
  );
}
