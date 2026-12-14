import type { FieldDef } from "@admigo/core";
import { cn } from "cn";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { ToggleGroup, ToggleGroupItem } from "@/shared/ui/shadcn";
import { useContentLocale } from "../model/content-locale";
import { localeProgress } from "../model/translation";
import type { LocaleMarks, LocaleState } from "../model/translation";

export interface LocaleChipsProps {
  readonly field: FieldDef;
  readonly value: unknown;
  readonly active: string;
  readonly onPick: (locale: string) => void;
  readonly invalid?: ReadonlySet<string>;
  readonly marks?: LocaleMarks;
  readonly className?: string;
}

function stateOf(state: LocaleState): "review" | "outdated" | "filled" | "missing" {
  if (state.review) return "review";
  if (state.outdated) return "outdated";
  return state.filled ? "filled" : "missing";
}

const DOTS = {
  filled: "bg-text-secondary",
  missing: "border border-border-strong",
  outdated: "bg-warning",
  review: "border border-warning",
} as const;

export function LocaleChips({
  field,
  value,
  active,
  onPick,
  invalid,
  marks,
  className,
}: LocaleChipsProps): ReactElement {
  const { t } = useTranslation();
  const { name } = useContentLocale();
  const progress = localeProgress(field, value, marks);
  return (
    <ToggleGroup
      data-slot="locale-chips"
      aria-label={t(($) => $.content.progress, {
        filled: progress.filled,
        total: progress.total,
      })}
      value={[active]}
      onValueChange={(next) => {
        const picked = next.at(-1);
        if (typeof picked === "string") onPick(picked);
      }}
      spacing={0.5}
      className={cn("flex-wrap", className)}
    >
      {progress.locales.map((state) => (
        <ToggleGroupItem
          key={state.locale}
          value={state.locale}
          aria-label={t(($) => $.content[stateOf(state)], {
            code: state.locale.toUpperCase(),
            language: name(state.locale),
          })}
          data-filled={state.filled}
          data-state-mark={stateOf(state)}
          data-invalid={invalid?.has(state.locale) === true || undefined}
          className="h-7 gap-1 rounded-sm px-1.5 font-mono text-2xs text-text-secondary transition-colors duration-instant hover:bg-fill-subtle aria-pressed:bg-fill aria-pressed:text-text-strong data-invalid:text-destructive"
        >
          {state.locale.toUpperCase()}
          <span aria-hidden className={cn("size-1.5 rounded-[50%]", DOTS[stateOf(state)])} />
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
