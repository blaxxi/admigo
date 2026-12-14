import { LanguageSquareIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useContentLocale } from "@/entities/resource";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/shared/ui/shadcn";

export function ContentLocaleMenu(): ReactElement | null {
  const { t } = useTranslation();
  const { locale, locales, setLocale, name } = useContentLocale();
  if (locales.length < 2) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            aria-label={t(($) => $.content.current, {
              code: locale.toUpperCase(),
              language: name(locale),
            })}
            className="shrink-0 gap-1 px-1.5 font-mono text-xs text-text-secondary transition-colors duration-instant hover:text-text-strong"
          />
        }
      >
        <HugeiconsIcon icon={LanguageSquareIcon} strokeWidth={1.5} className="size-4 text-icon" />
        {locale.toUpperCase()}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t(($) => $.content.language)}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={locale}
            onValueChange={(next) => {
              if (typeof next === "string") setLocale(next);
            }}
          >
            {locales.map((option) => (
              <DropdownMenuRadioItem key={option} value={option} className="gap-2">
                <span className="w-6 font-mono text-xs text-text-tertiary">
                  {option.toUpperCase()}
                </span>
                {name(option)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
