import { lazy, Suspense, useState } from "react";
import type { ReactElement } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { useTranslation } from "react-i18next";
import { loadCommandPalette } from "@/features/search-global";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/shadcn";
import { navLeaves } from "../model/nav-groups";
import { leafKey } from "./nav-badges";
import { useNavigationSections, useSpotLabel } from "../model/nav-sections";

interface PaletteRegionProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onAbout?: () => void;
}

function loadPalette() {
  return lazy(() => loadCommandPalette().then((palette) => ({ default: palette })));
}

function PaletteFailed({
  open,
  onOpenChange,
  onRetry,
}: PaletteRegionProps & { readonly onRetry: () => void }): ReactElement {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{t(($) => $.states.generic.title)}</DialogTitle>
          <DialogDescription>{t(($) => $.search.unavailable)}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onRetry}>
            {t(($) => $.search.retry)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function PaletteRegion({ open, onOpenChange, onAbout }: PaletteRegionProps): ReactElement {
  const [Palette, setPalette] = useState(loadPalette);
  const { groups, pages } = useNavigationSections();
  const spotLabel = useSpotLabel();
  const order = [
    ...pages.map((page) => page.path),
    ...groups.flatMap((group) => navLeaves(group.entries).map(leafKey)),
  ];
  const labels = Object.fromEntries(
    groups.flatMap((group) =>
      group.entries.flatMap((entry) =>
        entry.kind === "hub"
          ? entry.leaves.map((leaf) => [leafKey(leaf), spotLabel({ leaf, hub: entry })])
          : navLeaves([entry]).map((leaf) => [leafKey(leaf), spotLabel({ leaf })]),
      ),
    ),
  );
  return (
    <ErrorBoundary
      resetKeys={[open]}
      onReset={() => setPalette(loadPalette)}
      fallbackRender={({ resetErrorBoundary }) => (
        <PaletteFailed open={open} onOpenChange={onOpenChange} onRetry={resetErrorBoundary} />
      )}
    >
      <Suspense fallback={null}>
        <Palette
          open={open}
          onOpenChange={onOpenChange}
          onAbout={onAbout}
          order={order}
          labels={labels}
        />
      </Suspense>
    </ErrorBoundary>
  );
}
