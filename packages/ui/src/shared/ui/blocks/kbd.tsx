import type { ReactElement, ReactNode } from "react";
import { Kbd as KeyCap } from "@/shared/ui/shadcn";

export interface KbdProps {
  readonly children: ReactNode;
  readonly className?: string;
}

export function Kbd({ children, className }: KbdProps): ReactElement {
  return <KeyCap {...(className === undefined ? {} : { className })}>{children}</KeyCap>;
}
