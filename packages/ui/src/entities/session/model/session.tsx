import { AdminError } from "@admigo/core";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { withNetworkRetry } from "@/shared/api";
import type { SessionEvents } from "@/shared/api";
import type { AuthMechanism, AuthUser, SignInInput, SignInMethod } from "@/shared/auth";
import { isForbidden } from "@/shared/auth";

export type SessionStatus =
  | { readonly kind: "checking" }
  | { readonly kind: "signedOut" }
  | { readonly kind: "signedIn"; readonly user?: AuthUser }
  | { readonly kind: "expired"; readonly user?: AuthUser }
  | { readonly kind: "ended"; readonly reason: "disabled" | "external" }
  | { readonly kind: "failed"; readonly error: unknown };

export interface Session {
  readonly status: SessionStatus;
  readonly method: SignInMethod;
  readonly user?: AuthUser;
  readonly inApp: boolean;
  readonly signIn: (input: SignInInput) => Promise<void>;
  readonly completeSignIn: (callbackUrl: string) => Promise<string>;
  readonly signOut: () => Promise<void>;
  readonly expire: () => void;
  readonly retry: () => void;
}

const EXTERNAL: SignInMethod = { kind: "external" };
const SIGNED_OUT: SessionStatus = { kind: "signedOut" };
const ANONYMOUS: SessionStatus = { kind: "signedIn" };

const SessionContext = createContext<Session | undefined>(undefined);

const EXTERNAL_ENDED: SessionStatus = { kind: "ended", reason: "external" };

function settled(user: AuthUser | undefined, method: SignInMethod): SessionStatus {
  if (user !== undefined) return { kind: "signedIn", user };
  return method.kind === "external" ? EXTERNAL_ENDED : SIGNED_OUT;
}

function notKept(): AdminError {
  return new AdminError("unauthorized", "Signed in, but the session was not kept", {
    delivery: "answered",
  });
}

function userOf(status: SessionStatus): AuthUser | undefined {
  return status.kind === "signedIn" || status.kind === "expired" ? status.user : undefined;
}

export interface SessionProviderProps {
  readonly auth?: AuthMechanism;
  readonly events: SessionEvents;
  readonly children: ReactNode;
}

export function SessionProvider({ auth, events, children }: SessionProviderProps): ReactElement {
  const client = useQueryClient();
  const [status, setStatus] = useState<SessionStatus>(() =>
    auth === undefined ? ANONYMOUS : { kind: "checking" },
  );
  const [attempt, setAttempt] = useState(0);
  const current = useRef(status);
  const generation = useRef(0);
  useEffect(() => {
    current.current = status;
  }, [status]);
  const method = auth?.method ?? EXTERNAL;

  useEffect(() => {
    if (auth === undefined) return;
    let live = true;
    const stop = new AbortController();
    withNetworkRetry(() => auth.currentUser(), stop.signal).then(
      (user) => {
        if (live) setStatus(settled(user, auth.method));
      },
      (error: unknown) => {
        if (live)
          setStatus(
            isForbidden(error) ? { kind: "ended", reason: "disabled" } : { kind: "failed", error },
          );
      },
    );
    return () => {
      live = false;
      stop.abort();
    };
  }, [auth, attempt]);

  const adopt = useCallback(
    (user: AuthUser) => {
      generation.current += 1;
      const before = current.current;
      if (before.kind === "expired") {
        const previous = before.user;
        if (previous?.id !== undefined && previous.id !== user.id) client.clear();
        else void client.invalidateQueries();
      }
      setStatus({ kind: "signedIn", user });
    },
    [client],
  );

  const guarded = useCallback(async <T,>(run: () => Promise<T>): Promise<T | undefined> => {
    try {
      return await run();
    } catch (error) {
      if (!isForbidden(error)) throw error;
      generation.current += 1;
      setStatus({ kind: "ended", reason: "disabled" });
      return undefined;
    }
  }, []);

  const signIn = useCallback(
    async (input: SignInInput) => {
      if (auth === undefined) throw notKept();
      await guarded(async () => {
        await auth.login(input);
        if (input.kind === "redirect" && input.popup !== true) return;
        const user = await auth.currentUser();
        if (user === undefined) throw notKept();
        adopt(user);
      });
    },
    [auth, adopt, guarded],
  );

  const completeSignIn = useCallback(
    async (callbackUrl: string) => {
      if (auth?.completeLogin === undefined) throw notKept();
      const finish = auth.completeLogin;
      const returnTo = await guarded(async () => {
        const target = await finish(callbackUrl);
        const user = await auth.currentUser();
        if (user === undefined) throw notKept();
        adopt(user);
        return target;
      });
      return returnTo ?? "/";
    },
    [auth, adopt, guarded],
  );

  const signOut = useCallback(async () => {
    if (auth === undefined) return;
    const signedIn = current.current.kind === "signedIn";
    try {
      await auth.logout();
    } catch (error) {
      if (signedIn) throw error;
    }
    generation.current += 1;
    setStatus(SIGNED_OUT);
    client.clear();
  }, [auth, client]);

  const expire = useCallback(() => {
    const before = current.current;
    if (before.kind !== "signedIn") return;
    setStatus(
      auth === undefined || method.kind === "external"
        ? EXTERNAL_ENDED
        : { kind: "expired", user: before.user },
    );
  }, [auth, method.kind]);

  const retry = useCallback(() => {
    setStatus({ kind: "checking" });
    setAttempt((count) => count + 1);
  }, []);

  useEffect(() => events.subscribe(expire), [events, expire]);

  const value = useMemo(
    () => ({
      status,
      method,
      user: userOf(status),
      inApp: auth !== undefined && method.kind !== "external",
      signIn,
      completeSignIn,
      signOut,
      expire,
      retry,
    }),
    [status, method, auth, signIn, completeSignIn, signOut, expire, retry],
  );
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): Session {
  const session = use(SessionContext);
  if (session === undefined) throw new Error("SessionProvider is missing above this component.");
  return session;
}

export function useCurrentUser(): AuthUser | undefined {
  return use(SessionContext)?.user;
}
