import {
  createContext,
  startTransition,
  Suspense,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ReactElement, ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { activateI18n, configuredLocale, createI18n, deactivateI18n } from "./i18n";
import type { I18nSetup } from "./i18n";
import type { I18nConfig } from "./messages";
import { usePhoneNumbersLoaded } from "@/shared/lib/format/phone";
import { createFormatters } from "./formatters";
import type { FormatSetting, Formatters } from "./formatters";

const FormatContext = createContext<Formatters | undefined>(undefined);
const NO_CONFIG: I18nConfig = {};
const CHOICE_KEY = "admigo:ui-locale";

export interface UiLocale {
  readonly locale: string;
  readonly locales: readonly string[];
  readonly setLocale: (locale: string) => void;
}

const UiLocaleContext = createContext<UiLocale | undefined>(undefined);

function remembered(): string | undefined {
  try {
    return localStorage.getItem(CHOICE_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

function remember(locale: string): void {
  try {
    localStorage.setItem(CHOICE_KEY, locale);
  } catch {
    return;
  }
}

function Ready({
  setup,
  children,
}: {
  readonly setup: I18nSetup;
  readonly children: ReactNode;
}): ReactNode {
  use(setup.ready);
  useEffect(() => {
    activateI18n(setup.instance);
    return () => {
      deactivateI18n(setup.instance);
    };
  }, [setup]);
  return children;
}

export function LocaleProvider({
  config = NO_CONFIG,
  format,
  children,
}: {
  readonly config?: I18nConfig;
  readonly format?: FormatSetting;
  readonly children: ReactNode;
}): ReactElement {
  const [chosen, setChosen] = useState(remembered);
  const picked = configuredLocale(config, chosen);
  const effective = picked === undefined ? config : { ...config, locale: picked };
  const key = JSON.stringify(effective);
  const setLocale = useCallback((locale: string) => {
    remember(locale);
    startTransition(() => {
      setChosen(locale);
    });
  }, []);
  const setup = useMemo(() => {
    const stable: I18nConfig = JSON.parse(key);
    const created = createI18n(stable, navigator.languages);
    return { ...created, ready: created.ready.then(() => activateI18n(created.instance)) };
  }, [key]);
  const fixed = JSON.stringify(format ?? "browser");
  const phonesLoaded = usePhoneNumbersLoaded();
  const base = useMemo(
    () =>
      createFormatters({
        locale: setup.locale,
        currency: setup.currency,
        browser: navigator.languages,
        format: JSON.parse(fixed) as FormatSetting,
        ...(config.phoneCountry === undefined ? {} : { phoneCountry: config.phoneCountry }),
        ...(config.preferredCountries === undefined
          ? {}
          : { preferredCountries: config.preferredCountries }),
      }),
    [setup, fixed, config.phoneCountry, config.preferredCountries],
  );
  const formatters = useMemo(() => (phonesLoaded ? { ...base } : base), [base, phonesLoaded]);

  const uiLocale = useMemo(
    () => ({ locale: setup.locale, locales: setup.locales, setLocale }),
    [setup, setLocale],
  );

  return (
    <I18nextProvider i18n={setup.instance}>
      <FormatContext value={formatters}>
        <UiLocaleContext value={uiLocale}>
          <Suspense fallback={null}>
            <Ready setup={setup}>{children}</Ready>
          </Suspense>
        </UiLocaleContext>
      </FormatContext>
    </I18nextProvider>
  );
}

export function useUiLocale(): UiLocale {
  const value = use(UiLocaleContext);
  if (value === undefined) throw new Error("LocaleProvider is missing above this component.");
  return value;
}

export function useFormat(): Formatters {
  const formatters = use(FormatContext);
  if (formatters === undefined) {
    throw new Error("LocaleProvider is missing above this component.");
  }
  return formatters;
}
