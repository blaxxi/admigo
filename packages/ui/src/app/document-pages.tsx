import type { Admin } from "@admigo/core";
import { Settings02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { SettingsDocument } from "@/widgets/settings-document";
import type { AdmigoPage } from "./admigo-app";

export function withDocumentPages(
  admin: Admin,
  pages: readonly AdmigoPage[] | undefined,
): readonly AdmigoPage[] {
  const own = pages ?? [];
  const taken = new Set<string>(own.map((page) => page.path));
  const documents = admin.config.documents.flatMap((document): AdmigoPage[] => {
    const path: `/${string}` = `/${document.name}`;
    if (taken.has(path)) return [];
    return [
      {
        path,
        label: document.label,
        icon: <HugeiconsIcon icon={Settings02Icon} strokeWidth={1.5} />,
        element: <SettingsDocument key={document.name} document={document.name} />,
      },
    ];
  });
  return [...own, ...documents];
}
