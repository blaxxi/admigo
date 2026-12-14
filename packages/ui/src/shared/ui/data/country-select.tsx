import { Combobox } from "@base-ui/react/combobox";
import { Search01Icon, Tick02Icon, UnfoldMoreIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { lazy, Suspense, useMemo } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "@/shared/i18n";
import { FIELD_SURFACE } from "./field-surface";
import { callingCode, countryName, usePhoneCountries } from "@/shared/lib";
import type { PhoneCountry } from "@/shared/lib";

interface Country {
  readonly code: PhoneCountry;
  readonly name: string;
  readonly dial: string;
}

interface CountryGroup {
  readonly value: "preferred" | "all";
  readonly items: readonly Country[];
}

export interface CountrySelectProps {
  readonly value: PhoneCountry;
  readonly compact: boolean;
  readonly onChange: (country: PhoneCountry) => void;
}

const HEADER_CLEARANCE = 52;
const EDGE = 8;

const FlagIcon = lazy(async () => ({ default: (await import("./flag-icon")).FlagIcon }));

export function CountryFlag({ code }: { readonly code: string }): ReactElement {
  return (
    <span
      aria-hidden
      data-slot="country-flag"
      className="flex h-3.5 w-5 shrink-0 overflow-hidden rounded-[2px] bg-fill shadow-edge"
    >
      <Suspense fallback={null}>
        <FlagIcon code={code} />
      </Suspense>
    </span>
  );
}

function matches(country: Country, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase();
  if (needle === "") return true;
  const digits = needle.replace(/^\+/u, "");
  return (
    country.name.toLocaleLowerCase().includes(needle) ||
    country.code.toLocaleLowerCase() === needle ||
    (digits !== "" && /^\d+$/u.test(digits) && country.dial.slice(1).startsWith(digits))
  );
}

function CountryItem({ country }: { readonly country: Country }): ReactElement {
  return (
    <Combobox.Item
      value={country}
      className="grid h-8 cursor-default grid-cols-[20px_minmax(0,1fr)_auto_16px] items-center gap-2 rounded-md px-2 text-sm text-text outline-none transition-colors duration-instant data-highlighted:bg-fill-subtle"
    >
      <CountryFlag code={country.code} />
      <span className="truncate" title={country.name}>
        {country.name}
      </span>
      <span className="text-xs text-text-secondary tabular-nums">{country.dial}</span>
      <Combobox.ItemIndicator className="flex size-4 items-center justify-center text-text-strong">
        <HugeiconsIcon icon={Tick02Icon} strokeWidth={1.5} className="size-3.5" />
      </Combobox.ItemIndicator>
    </Combobox.Item>
  );
}

export function CountrySelect({ value, compact, onChange }: CountrySelectProps): ReactElement {
  const { t } = useTranslation();
  const format = useFormat();
  const regions = usePhoneCountries();
  const countries = useMemo(() => {
    return regions
      .map((code) => ({ code, name: countryName(format.locale, code), dial: callingCode(code) }))
      .sort((left, right) => left.name.localeCompare(right.name, format.locale));
  }, [format.locale, regions]);
  const groups = useMemo((): readonly CountryGroup[] => {
    const preferred = format.preferredCountries.flatMap((code) =>
      countries.filter((country) => country.code === code),
    );
    return preferred.length === 0
      ? [{ value: "all", items: countries }]
      : [
          { value: "preferred", items: preferred },
          { value: "all", items: countries },
        ];
  }, [countries, format.preferredCountries]);
  const selected = countries.find((country) => country.code === value);
  return (
    <Combobox.Root
      items={groups}
      value={selected ?? null}
      itemToStringLabel={(country: Country) => country.name}
      isItemEqualToValue={(left: Country, right: Country) => left.code === right.code}
      filter={(country: Country, query: string) => matches(country, query)}
      onValueChange={(next: Country | null) => {
        if (next !== null) onChange(next.code);
      }}
    >
      <Combobox.Trigger
        aria-label={t(($) => $.form.country)}
        data-slot="phone-country"
        className={cn(
          FIELD_SURFACE,
          "flex shrink-0 items-center gap-1.5 px-2 text-text-strong outline-none",
          compact ? "h-(--control-h)" : "h-(--field-h)",
        )}
      >
        <CountryFlag code={value} />
        <span className="tabular-nums">{selected?.dial}</span>
        <HugeiconsIcon
          data-slot="chevron"
          icon={UnfoldMoreIcon}
          strokeWidth={1.5}
          className="size-3 shrink-0 text-icon"
        />
      </Combobox.Trigger>
      <Combobox.Portal>
        <Combobox.Positioner
          side="bottom"
          align="start"
          sideOffset={4}
          collisionPadding={{ top: HEADER_CLEARANCE, bottom: EDGE, left: EDGE, right: EDGE }}
          className="isolate z-50"
        >
          <Combobox.Popup
            data-slot="combobox-content"
            className="flex max-h-[min(360px,var(--available-height))] w-max max-w-90 min-w-80 flex-col overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-pop outline-none"
          >
            <div className="flex h-9 shrink-0 items-center gap-1.5 border-b border-border px-2.5">
              <HugeiconsIcon
                icon={Search01Icon}
                strokeWidth={1.5}
                className="size-3.5 shrink-0 text-icon"
              />
              <Combobox.Input
                aria-label={t(($) => $.form.searchCountries)}
                placeholder={t(($) => $.form.searchCountries)}
                className="min-w-0 flex-1 bg-transparent text-sm text-text-strong outline-none placeholder:text-text-tertiary"
              />
            </div>
            <Combobox.Empty className="px-3 py-2 text-sm text-text-secondary empty:hidden">
              {t(($) => $.filters.empty)}
            </Combobox.Empty>
            <Combobox.List className="max-h-80 min-h-0 overflow-y-auto overscroll-contain p-1">
              {(group: CountryGroup) => (
                <Combobox.Group key={group.value} items={group.items}>
                  {group.value === "all" && groups.length > 1 ? (
                    <Combobox.Separator className="-mx-1 my-1 h-px bg-border" />
                  ) : null}
                  <Combobox.Collection>
                    {(country: Country) => <CountryItem key={country.code} country={country} />}
                  </Combobox.Collection>
                </Combobox.Group>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
