import { ComputerIcon, Moon02Icon, Sun03Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useAppearance } from "@/shared/lib";
import type { ColorSchemeSetting } from "@/shared/lib";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/shared/ui/shadcn";

const SCHEMES = [
  { value: "light", icon: Sun03Icon },
  { value: "dark", icon: Moon02Icon },
  { value: "system", icon: ComputerIcon },
] as const;

function isScheme(value: unknown): value is ColorSchemeSetting {
  return SCHEMES.some((scheme) => scheme.value === value);
}

export function ThemeSwitch(): ReactElement | null {
  const { t } = useTranslation();
  const { scheme, setScheme, switchable } = useAppearance();
  const current = SCHEMES.find((option) => option.value === scheme) ?? SCHEMES[2];
  if (!switchable) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            data-slot="theme-switch"
            aria-label={t(($) => $.appearance.theme)}
            className="text-icon transition-colors hover:text-text-strong"
          />
        }
      >
        <HugeiconsIcon icon={current.icon} strokeWidth={1.5} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={4} className="w-36">
        <DropdownMenuRadioGroup
          value={scheme}
          onValueChange={(value) => isScheme(value) && setScheme(value)}
        >
          {SCHEMES.map(({ value, icon }) => (
            <DropdownMenuRadioItem key={value} value={value}>
              <HugeiconsIcon icon={icon} strokeWidth={1.5} />
              {t(($) => $.appearance[value])}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
