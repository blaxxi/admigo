import { formatForDisplay } from "@tanstack/react-hotkeys";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import type { AdmigoMessages } from "@/shared/i18n";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/shadcn";
import { Kbd, KbdGroup } from "@/shared/ui/shadcn";
import { useAdmin } from "@/shared/api";
import { LAYOUT_KEYS } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import { useRegisteredShortcuts } from "@/shared/lib";
import { navKeys } from "../model/nav";
import { navResources } from "@/entities/resource";

export const SHORTCUTS = {
  search: "Mod+K",
  sidebar: "Mod+B",
  help: "?",
} as const;

const ROWS: ReadonlyArray<{
  readonly keys: readonly string[];
  readonly label: ($: AdmigoMessages) => string;
}> = [
  { keys: [formatForDisplay(SHORTCUTS.search)], label: ($) => $.shortcuts.openSearch },
  { keys: [formatForDisplay(SHORTCUTS.sidebar)], label: ($) => $.shortcuts.toggleSidebar },
  { keys: ["?"], label: ($) => $.shortcuts.showShortcuts },
  { keys: ["←", "↑", "→", "↓"], label: ($) => $.shortcuts.moveInGrid },
  { keys: LAYOUT_KEYS.table, label: ($) => $.shortcuts.showTable },
  { keys: LAYOUT_KEYS.board, label: ($) => $.shortcuts.showBoard },
];

export function ShortcutsSheet({
  open,
  onOpenChange,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();
  const admin = useAdmin();
  const label = useLabel();
  const resources = navResources(admin);
  const keys = navKeys(resources.map(({ def }) => def.name));
  const custom = useRegisteredShortcuts();
  const rows = [
    ...ROWS.map((row) => ({ keys: row.keys, text: t(row.label) })),
    ...custom.map((entry) => ({ keys: [entry.keys], text: entry.label })),
    ...resources.flatMap((resource, index) => {
      const sequence = keys[index];
      if (sequence === undefined) return [];
      return [
        {
          keys: sequence,
          text: t(($) => $.shortcuts.goTo, { resource: label.resource(resource.def) }),
        },
      ];
    }),
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t(($) => $.shortcuts.title)}</DialogTitle>
          <DialogDescription>{t(($) => $.shortcuts.description)}</DialogDescription>
        </DialogHeader>
        <dl className="flex flex-col divide-y">
          {rows.map((row) => (
            <div key={row.keys.join()} className="flex h-9 items-center justify-between gap-4">
              <dt className="text-foreground">{row.text}</dt>
              <dd>
                <KbdGroup>
                  {row.keys.map((key) => (
                    <Kbd key={key}>{key}</Kbd>
                  ))}
                </KbdGroup>
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
