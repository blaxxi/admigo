import { AdminError } from "@admigo/core";
import type { CredentialLimits, SignInInput, SignInMethod, SignInOption } from "./types";

export interface PasswordForm {
  readonly identifier?: "email" | "username";
  readonly fields?: { readonly identifier?: string; readonly password?: string };
  readonly remember?: string;
  readonly forgot?: string;
  readonly maxLength?: CredentialLimits;
}

type PasswordInput = Extract<SignInInput, { kind: "password" }>;

export function passwordMethod(form: PasswordForm): SignInMethod {
  return passwordOption(form);
}

export function passwordOption(form: PasswordForm): Extract<SignInOption, { kind: "password" }> {
  return {
    kind: "password",
    identifier: form.identifier ?? "email",
    remember: form.remember !== undefined,
    ...(form.forgot === undefined ? {} : { forgot: form.forgot }),
    ...(form.maxLength === undefined ? {} : { maxLength: form.maxLength }),
  };
}

export function unsupportedInput(input: SignInInput): AdminError {
  return new AdminError("unsupported", `This sign-in does not accept ${input.kind} input`, {
    delivery: "notSent",
  });
}

export function passwordInput(input: SignInInput): PasswordInput {
  if (input.kind !== "password") throw unsupportedInput(input);
  return input;
}

export function passwordBody(form: PasswordForm, input: PasswordInput): Record<string, unknown> {
  const identifier = form.fields?.identifier ?? form.identifier ?? "email";
  const password = form.fields?.password ?? "password";
  return {
    ...input.extra,
    [identifier]: input.identifier,
    [password]: input.password,
    ...(form.remember === undefined ? {} : { [form.remember]: input.remember ?? false }),
  };
}
