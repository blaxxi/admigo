import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { ADMIGO_SITE } from "@/shared/config";
import { ADMIGO_VERSION } from "@/shared/lib";
import { AdmigoMark, AdmigoWordmark } from "./admigo-mark";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/shadcn";

const LINK = "outline-none transition-colors duration-instant focus-visible:focus-inset";
const HINT_DELAY_MS = 120;
const RAIL_SIDE_OFFSET = 8;

export interface AttributionProps {
  readonly onOpen?: () => void;
}

function useAboutLabel(): string {
  const { t } = useTranslation();
  return ADMIGO_VERSION === undefined
    ? t(($) => $.appearance.about)
    : t(($) => $.appearance.aboutVersion, { version: ADMIGO_VERSION });
}

export function Attribution({ onOpen }: AttributionProps): ReactElement {
  const { t } = useTranslation();
  const about = useAboutLabel();
  const className = `${LINK} flex h-7 cursor-pointer items-center gap-2 rounded-md px-2 text-text-tertiary transition-colors duration-instant hover:text-text-secondary`;
  const content = (
    <>
      <AdmigoWordmark className="h-3 w-auto shrink-0" />
      {ADMIGO_VERSION === undefined ? null : (
        <span className="rounded-sm bg-fill px-1 font-mono text-2xs font-medium text-text-secondary tabular-nums">
          {ADMIGO_VERSION}
        </span>
      )}
    </>
  );
  if (onOpen === undefined) {
    return (
      <a
        href={ADMIGO_SITE}
        target="_blank"
        rel="noopener"
        aria-label={
          ADMIGO_VERSION === undefined
            ? t(($) => $.shell.attributionLinkPlain)
            : t(($) => $.shell.attributionLink, { version: ADMIGO_VERSION })
        }
        data-slot="attribution"
        className={className}
      >
        {content}
      </a>
    );
  }
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={about}
      data-slot="attribution"
      className={className}
    >
      {content}
    </button>
  );
}

export function AttributionMark({
  onOpen,
  side = "right",
  caption = false,
}: {
  readonly onOpen: () => void;
  readonly side?: "right" | "bottom";
  readonly caption?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const label = useAboutLabel();
  if (caption)
    return (
      <div
        data-slot="rail-item"
        className="relative flex w-full flex-col items-center gap-1 rounded-lg px-1 py-2 text-text-tertiary transition-colors hover:bg-fill-subtle hover:text-text-strong"
      >
        <AdmigoMark className="size-4" />
        <span aria-hidden data-slot="rail-caption" className="text-xs/4 font-medium">
          {t(($) => $.shell.attributionPlain)}
        </span>
        <button
          type="button"
          onClick={onOpen}
          aria-label={label}
          data-slot="attribution"
          className={`${LINK} absolute inset-0 cursor-pointer rounded-lg`}
        />
      </div>
    );
  return (
    <Tooltip>
      <TooltipTrigger
        delay={HINT_DELAY_MS}
        render={
          <button
            type="button"
            onClick={onOpen}
            aria-label={label}
            data-slot="attribution"
            className={`${LINK} flex size-8 cursor-pointer items-center justify-center rounded-md text-text-tertiary transition-colors hover:bg-fill-subtle hover:text-text-strong`}
          />
        }
      >
        <AdmigoMark className="size-4" />
      </TooltipTrigger>
      <TooltipContent side={side} sideOffset={RAIL_SIDE_OFFSET}>
        {ADMIGO_VERSION === undefined
          ? t(($) => $.shell.attributionPlain)
          : t(($) => $.shell.attribution, { version: ADMIGO_VERSION })}
      </TooltipContent>
    </Tooltip>
  );
}
