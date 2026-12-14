import { validateConfig } from "@admigo/core";
import type { Admin } from "@admigo/core";
import { useEffect, useRef } from "react";
import { isDevelopment } from "@/shared/lib";

type Keyed = Readonly<Record<string, unknown>> | undefined;

export interface KeyedDisplay {
  readonly lists?: Keyed;
  readonly records?: Keyed;
  readonly sections?: Keyed;
  readonly forms?: Keyed;
  readonly fields?: Keyed;
}

export function useSettingsWarnings(admin: Admin, display: KeyedDisplay | undefined): void {
  const checked = useRef(false);
  useEffect(() => {
    if (!isDevelopment() || checked.current) return;
    checked.current = true;
    const settings = {
      "display.lists": display?.lists,
      "display.records": display?.records,
      "display.sections": display?.sections,
      "display.forms": display?.forms,
      "display.fields": display?.fields,
    };
    for (const issue of validateConfig(admin.config, { settings }))
      if (issue.code === "settings.unknownResource") console.warn(`[admigo] ${issue.message}`);
  });
}
