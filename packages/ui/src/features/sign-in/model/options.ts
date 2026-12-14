import type { SignInMethod, SignInOption } from "@/shared/auth";

export type PasswordOption = Extract<SignInOption, { kind: "password" }>;
export type ApiKeyOption = Extract<SignInOption, { kind: "apiKey" }>;
export type RedirectOption = Extract<SignInOption, { kind: "redirect" }>;

export function optionsOf(method: SignInMethod): readonly SignInOption[] {
  switch (method.kind) {
    case "choice":
      return method.options;
    case "external":
      return [];
    default:
      return [method];
  }
}

export function redirectsOf(options: readonly SignInOption[]): readonly RedirectOption[] {
  return options.filter((option): option is RedirectOption => option.kind === "redirect");
}

export function passwordOf(options: readonly SignInOption[]): PasswordOption | undefined {
  return options.find((option): option is PasswordOption => option.kind === "password");
}

export function apiKeyOf(options: readonly SignInOption[]): ApiKeyOption | undefined {
  return options.find((option): option is ApiKeyOption => option.kind === "apiKey");
}
