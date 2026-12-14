import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { ADMIGO_SITE } from "@/shared/config";
import { ADMIGO_VERSION } from "@/shared/lib";
import { AdmigoMark } from "@/shared/ui/brand";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/shadcn";

export function AboutDialog({
  open,
  onOpenChange,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm" showCloseButton={false}>
        <DialogHeader className="flex-row items-center gap-3">
          <AdmigoMark className="size-6 shrink-0 text-text-strong" />
          <div className="flex min-w-0 flex-col">
            <DialogTitle className="text-base font-semibold text-text-strong">
              {ADMIGO_VERSION === undefined
                ? t(($) => $.shell.attributionPlain)
                : t(($) => $.shell.attribution, { version: ADMIGO_VERSION })}
            </DialogTitle>
            <DialogDescription className="text-sm text-text-secondary">
              {t(($) => $.appearance.aboutDescription)}
            </DialogDescription>
          </div>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t(($) => $.appearance.close)}
          </Button>
          <Button
            render={<a href={ADMIGO_SITE} target="_blank" rel="noopener" />}
            nativeButton={false}
          >
            {t(($) => $.appearance.website)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
