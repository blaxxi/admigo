import { useRouter, useSearch } from "@tanstack/react-router";
import type { SignInInput } from "@/shared/auth";
import { REDIRECT_PARAM, ROUTE_PATHS } from "@/shared/config";
import type { RedirectOption } from "./options";
import { callbackUrl, safeReturnTo } from "./return-to";

export function useReturnTo(): string {
  const search: Readonly<Record<string, unknown>> = useSearch({ strict: false });
  return safeReturnTo(search[REDIRECT_PARAM]);
}

export function useRedirectInput(
  returnTo: string,
  popup: boolean,
): (option: RedirectOption) => SignInInput {
  const router = useRouter();
  return (option) => ({
    kind: "redirect",
    returnTo,
    callbackUrl: callbackUrl(router.options.basepath, ROUTE_PATHS.signInCallback),
    ...(option.provider === undefined ? {} : { provider: option.provider }),
    ...(popup ? { popup: true } : {}),
  });
}
