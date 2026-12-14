import { useState } from "react";
import { useSession } from "@/entities/session";
import type { SignInInput, SignInOption } from "@/shared/auth";
import { signInFailure } from "./failure";
import type { SignInFailure } from "./failure";

export interface Attempt {
  readonly pending: SignInOption | undefined;
  readonly failure: SignInFailure | undefined;
  readonly run: (option: SignInOption, input: SignInInput, onFailure?: () => void) => Promise<void>;
  readonly reset: () => void;
}

export function useAttempt(): Attempt {
  const { signIn } = useSession();
  const [pending, setPending] = useState<SignInOption>();
  const [failure, setFailure] = useState<SignInFailure>();
  return {
    pending,
    failure,
    run: async (option, input, onFailure) => {
      setPending(option);
      setFailure(undefined);
      try {
        await signIn(input);
      } catch (error) {
        setFailure(signInFailure(error, option));
        onFailure?.();
      } finally {
        setPending(undefined);
      }
    },
    reset: () => setFailure(undefined),
  };
}
