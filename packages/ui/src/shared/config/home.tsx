import { Home01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSettings } from "./settings";

export interface HomeLink {
  readonly label?: string;
  readonly icon?: ReactNode;
}

export interface HomeLinkParts {
  readonly label: string;
  readonly icon: (className: string) => ReactElement;
}

export function useHomeLink(): HomeLinkParts {
  const { t } = useTranslation();
  const { homeLink } = useSettings();
  const own = homeLink?.icon;
  return {
    label: homeLink?.label ?? t(($) => $.shell.home),
    icon: (className) =>
      own === undefined ? (
        <HugeiconsIcon icon={Home01Icon} strokeWidth={1.5} className={className} />
      ) : (
        <span
          aria-hidden
          className={cn(className, "flex items-center justify-center [&>svg]:size-full")}
        >
          {own}
        </span>
      ),
  };
}
