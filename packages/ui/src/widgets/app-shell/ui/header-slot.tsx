import { createContext, use, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { createPortal } from "react-dom";

type Target = HTMLElement | null;

const SlotContext = createContext<{
  readonly target: Target;
  readonly setTarget: (element: Target) => void;
}>({ target: null, setTarget: () => undefined });

export function HeaderSlotProvider({ children }: { readonly children: ReactNode }): ReactElement {
  const [target, setTarget] = useState<Target>(null);
  return <SlotContext value={{ target, setTarget }}>{children}</SlotContext>;
}

export function HeaderSlotTarget(): ReactElement {
  const { setTarget } = use(SlotContext);
  return <div ref={setTarget} data-slot="header-slot" className="flex shrink-0 items-center" />;
}

export function HeaderSlot({ children }: { readonly children: ReactNode }): ReactElement | null {
  const { target } = use(SlotContext);
  return target === null ? null : createPortal(children, target);
}
