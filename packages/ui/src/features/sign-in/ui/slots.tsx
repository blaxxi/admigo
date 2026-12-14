import { createContext, use } from "react";
import type { ReactNode } from "react";

export interface SignInProviderButtonProps {
  readonly provider?: string;
  readonly label: string;
  readonly mark: ReactNode;
  readonly pending: boolean;
  readonly disabled: boolean;
  readonly onClick: () => void;
}

export interface SignInSlots {
  readonly fields?: ReactNode;
  readonly renderProvider?: (button: SignInProviderButtonProps) => ReactNode;
}

const SlotsContext = createContext<SignInSlots>({});

export const SignInSlotsProvider = SlotsContext;

export function useSignInSlots(): SignInSlots {
  return use(SlotsContext);
}
