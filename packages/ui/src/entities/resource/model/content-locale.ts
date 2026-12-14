import type { ResourceDef } from "@admigo/core";
import { useCallback, useMemo } from "react";
import { useAdmin } from "@/shared/api";
import { recordSettings, useSettings } from "@/shared/config";
import { useFormat } from "@/shared/i18n";
import { storedSetting, useStoredSetting } from "@/shared/lib";
import { recordFace } from "./presentation";
import type { RecordFace } from "./presentation";
import { faviconUrl, recordSite } from "./site";
import { contentLocales } from "./translation";

type Row = Readonly<Record<string, unknown>>;

const LOCALE_TAG = /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i;

const contentLocaleSetting = storedSetting("admigo_content_locale", (value): value is string =>
  LOCALE_TAG.test(value),
);

export interface ContentLocale {
  readonly locale: string;
  readonly locales: readonly string[];
  readonly setLocale: (locale: string) => void;
  readonly name: (locale: string) => string;
}

function preferred(locales: readonly string[], uiLocale: string): string {
  const language = uiLocale.split("-")[0] ?? uiLocale;
  return (
    locales.find((locale) => locale === uiLocale || locale === language) ?? locales[0] ?? language
  );
}

export function useContentLocale(): ContentLocale {
  const admin = useAdmin();
  const format = useFormat();
  const locales = useMemo(
    () => contentLocales(admin.resources.map((resource) => resource.def)),
    [admin],
  );
  const fallback = preferred(locales, format.locale);
  const stored = useStoredSetting(contentLocaleSetting, fallback);
  return {
    name: format.language,
    locale: locales.includes(stored) ? stored : fallback,
    locales,
    setLocale: contentLocaleSetting.write,
  };
}

export function useRecordFace(): (def: ResourceDef, record: Row) => RecordFace {
  const { locale } = useContentLocale();
  const { fields, favicons, records } = useSettings();
  return useCallback(
    (def, record) => {
      const face = recordFace(def, record, locale);
      const fit =
        face.imageField === undefined ? undefined : fields?.[def.name]?.[face.imageField]?.fit;
      const fitted = fit === undefined ? face : { ...face, fit };
      if (face.image !== undefined || face.shape === "person") return fitted;
      const site = recordSite(def, record, recordSettings(records, def.name).face?.site);
      const logo = site === undefined ? undefined : faviconUrl(favicons, site);
      return logo === undefined
        ? fitted
        : { ...fitted, image: logo, fit: "contain", mark: "monogram" };
    },
    [locale, fields, favicons, records],
  );
}
