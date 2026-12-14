import { AdminError } from "@admigo/core";
import { unsupportedInput } from "./password";
import { slot } from "./storage";
import type {
  AuthMechanism,
  AuthUser,
  RequestValues,
  SignInInput,
  SignInMethod,
  SignInOption,
} from "./types";

const NOTHING: RequestValues = {};

function optionOf(method: SignInMethod): SignInOption {
  if (method.kind === "choice" || method.kind === "external") {
    throw new Error(`createAuth cannot offer a ${method.kind} sign-in as one of its methods.`);
  }
  return method;
}

function labelOf(option: SignInOption): string {
  return option.kind === "redirect" ? `redirect:${option.provider ?? ""}` : option.kind;
}

function takes(option: SignInOption, input: SignInInput): boolean {
  switch (input.kind) {
    case "password":
    case "apiKey":
      return option.kind === input.kind;
    case "redirect":
      return (
        option.kind === "redirect" &&
        (input.provider === undefined || option.provider === input.provider)
      );
  }
}

export function isForbidden(error: unknown): boolean {
  return error instanceof AdminError && error.kind === "forbidden";
}

function nothingWaiting(): AdminError {
  return new AdminError("unauthorized", "No sign-in is waiting for this answer", {
    delivery: "notSent",
  });
}

export function createChoiceAuth(mechanisms: readonly AuthMechanism[]): AuthMechanism {
  const options = mechanisms.map(({ method }) => optionOf(method));
  const name = `choice:${options.map(labelOf).join(",")}`;
  const parseIndex = (raw: unknown): number | undefined =>
    typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw < mechanisms.length
      ? raw
      : undefined;
  const remembered = slot("session", name, parseIndex);
  const pending = slot("session", `${name}:pending`, parseIndex);
  let active = remembered.read();

  function activate(index: number | undefined): void {
    active = index;
    if (index === undefined) remembered.clear();
    else remembered.write(index);
  }

  function mechanism(index: number): AuthMechanism {
    const found = mechanisms[index];
    if (found === undefined) throw new Error(`No sign-in method at position ${String(index)}.`);
    return found;
  }

  function current(): AuthMechanism | undefined {
    return active === undefined ? undefined : mechanism(active);
  }

  async function currentUser(): Promise<AuthUser | undefined> {
    const indices = mechanisms.map((_, index) => index);
    const order =
      active === undefined ? indices : [active, ...indices.filter((index) => index !== active)];
    let failure: unknown;
    let answered = false;
    for (const index of order) {
      try {
        const user = await mechanism(index).currentUser();
        answered = true;
        if (user !== undefined) {
          activate(index);
          return user;
        }
      } catch (error) {
        if (isForbidden(error)) throw error;
        failure ??= error;
      }
    }
    activate(undefined);
    if (!answered) throw failure;
    return undefined;
  }

  async function completeLogin(callbackUrl: string): Promise<string> {
    const index =
      pending.read() ?? mechanisms.findIndex((candidate) => candidate.completeLogin !== undefined);
    pending.clear();
    const finish = mechanisms[index]?.completeLogin;
    if (finish === undefined) throw nothingWaiting();
    const target = await finish(callbackUrl);
    activate(index);
    return target;
  }

  const shared = mechanisms.some(({ credentials }) => credentials === "include");
  const redirects = mechanisms.some((candidate) => candidate.completeLogin !== undefined);

  return {
    method: { kind: "choice", options },
    ...(shared ? { credentials: "include" } : {}),
    login: async (input) => {
      const index = options.findIndex((option) => takes(option, input));
      if (index === -1) throw unsupportedInput(input);
      if (input.kind === "redirect" && input.popup !== true) pending.write(index);
      await mechanism(index).login(input);
      activate(index);
    },
    logout: async () => {
      await current()?.logout();
      activate(undefined);
    },
    currentUser,
    headers: () => current()?.headers() ?? Promise.resolve(NOTHING),
    query: () => current()?.query() ?? Promise.resolve(NOTHING),
    refresh: (error) => current()?.refresh(error) ?? Promise.resolve(false),
    ...(redirects ? { completeLogin } : {}),
  };
}
