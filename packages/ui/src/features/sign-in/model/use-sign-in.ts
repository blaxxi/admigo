import { useTranslation } from "react-i18next";
import { useSession } from "@/entities/session";
import type { SignInOption } from "@/shared/auth";
import { useAttempt } from "./attempt";
import type { SignInFailure } from "./failure";
import { apiKeyOf, optionsOf, passwordOf, redirectsOf } from "./options";
import type { ApiKeyOption, RedirectOption } from "./options";
import { useRedirectInput, useReturnTo } from "./redirect";

export interface SignInPasswordValues {
  readonly identifier: string;
  readonly password: string;
  readonly remember?: boolean;
  readonly extra?: Readonly<Record<string, string>>;
}

export interface SignInState {
  readonly options: readonly SignInOption[];
  readonly providers: readonly RedirectOption[];
  readonly pending: SignInOption | undefined;
  readonly failure: SignInFailure | undefined;
  readonly message: string | undefined;
  readonly password: (values: SignInPasswordValues) => Promise<void>;
  readonly apiKey: (key: string, remember?: boolean) => Promise<void>;
  readonly redirect: (option?: RedirectOption) => Promise<void>;
  readonly reset: () => void;
}

const API_KEY: ApiKeyOption = { kind: "apiKey" };

export function useSignIn(): SignInState {
  const { t } = useTranslation();
  const { method } = useSession();
  const attempt = useAttempt();
  const options = optionsOf(method);
  const providers = redirectsOf(options);
  const toInput = useRedirectInput(useReturnTo(), false);
  const failure = attempt.failure;
  return {
    options,
    providers,
    pending: attempt.pending,
    failure,
    message: failure === undefined ? undefined : t(($) => $.auth.failure[failure]),
    password: async (values) => {
      const option = passwordOf(options);
      if (option === undefined) return;
      await attempt.run(option, {
        kind: "password",
        identifier: values.identifier,
        password: values.password,
        ...(option.remember && values.remember !== undefined ? { remember: values.remember } : {}),
        ...(values.extra === undefined ? {} : { extra: values.extra }),
      });
    },
    apiKey: async (key, remember) => {
      const option = apiKeyOf(options) ?? API_KEY;
      await attempt.run(option, {
        kind: "apiKey",
        key,
        ...(option.remember === true && remember !== undefined ? { remember } : {}),
      });
    },
    redirect: async (option = providers[0]) => {
      if (option === undefined) return;
      await attempt.run(option, toInput(option));
    },
    reset: attempt.reset,
  };
}
