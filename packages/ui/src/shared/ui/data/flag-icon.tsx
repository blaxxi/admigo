import * as Flags from "country-flag-icons/react/3x2";
import type { ReactElement } from "react";

export function FlagIcon({ code }: { readonly code: string }): ReactElement | null {
  const Icon = Object.hasOwn(Flags, code) ? Flags[code as keyof typeof Flags] : undefined;
  return Icon === undefined ? null : <Icon className="size-full object-cover" />;
}
